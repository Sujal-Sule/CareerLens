const WebSocket = require('ws');
const jwt = require('jsonwebtoken');
const InterviewSession = require('../models/InterviewSession');
const { gatherStudentInterviewContext } = require('./interviewService');
const { startManualAiObservation } = require('../instrumentation');

const LIVE_MODELS = [
  { id: 'models/gemini-3.8-live', label: 'Gemini 3.8 Live (Recommended)' },
  { id: 'models/gemini-3.1-flash-live-preview', label: 'Gemini 3.1 Flash Live (Low Latency)' },
  { id: 'models/gemini-2.5-flash-native-audio-preview-12-2025', label: 'Gemini 2.5 Flash Native Audio' }
];

const LIVE_VOICES = [
  { id: 'Aoede', label: 'Aoede — Warm & Conversational' },
  { id: 'Kore', label: 'Kore — Clear & Structured' },
  { id: 'Puck', label: 'Puck — Friendly & Upbeat' },
  { id: 'Charon', label: 'Charon — Calm & Deep' },
  { id: 'Fenrir', label: 'Fenrir — Crisp Technical' },
  { id: 'Zephyr', label: 'Zephyr — Natural Neutral' }
];

const LANGUAGE_MODES = [
  { id: 'MULTILINGUAL', label: 'English + Hindi / Hinglish (Multilingual)' },
  { id: 'HINDI', label: 'Hindi / Hinglish Primary (हिंदी / Hinglish)' },
  { id: 'ENGLISH', label: 'English (Technical Interview)' }
];

const ALLOWED_MODEL_IDS = new Set(LIVE_MODELS.map((m) => m.id));
const ALLOWED_VOICE_IDS = new Set(LIVE_VOICES.map((v) => v.id));

function getLiveCapabilities() {
  return {
    configured: Boolean(process.env.GEMINI_API_KEY),
    models: LIVE_MODELS,
    voices: LIVE_VOICES,
    languages: LANGUAGE_MODES
  };
}

function buildLanguageInstruction(languageMode) {
  if (languageMode === 'HINDI') {
    return (
      'Conduct this interview primarily in warm, natural conversational Hindi/Hinglish ' +
      '(keeping technical terms like API, React, Docker, database, latency in English as commonly spoken in India). ' +
      'Understand English, Hindi, and Hinglish seamlessly. Do not penalize language choice; evaluate technical depth and honesty.'
    );
  }
  if (languageMode === 'ENGLISH') {
    return (
      'Conduct the interview in clear, professional English suited to technical engineering interviews. ' +
      'Understand Indian English accents effortlessly, and if the candidate occasionally clarifies in Hindi/Hinglish, understand their meaning gracefully and respond in clear English.'
    );
  }
  return (
    'You are fluent in English, Hindi, and Hinglish. ' +
    'Speak clearly in natural Indian/neutral English, and seamlessly switch into Hindi or Hinglish whenever the candidate prefers Hindi/Hinglish or seems more comfortable explaining complex ideas in Hindi. ' +
    'Never judge fluency, accent, or filler words ("umm", "uh", "actually", "matlab") negatively — focus strictly on engineering understanding.'
  );
}

function buildInterviewerSystemInstruction(ctx, session, languageMode) {
  const projectLines = (ctx.studentProjects || []).slice(0, 4).map(
    (p, idx) => `${idx + 1}. ${p.title} (${(p.technologies || []).join(', ') || 'General'}): ${p.description || 'No description'}`
  );
  const openingPrompt = session.turns?.[0]?.prompt || '';

  return [
    `You are a supportive, realistic senior technical interviewer conducting a live spoken mock interview for "${ctx.jobTitle || ctx.targetRole}"${ctx.company ? ` at ${ctx.company}` : ''}.`,
    buildLanguageInstruction(languageMode),
    `Target Role: ${ctx.targetRole}`,
    `Strong Skills: ${(ctx.strongSkills || []).slice(0, 8).join(', ') || 'None verified yet'}`,
    `Skill Gaps to Probe Gently: ${(ctx.gaps || []).join(', ') || 'Architecture & edge cases'}`,
    projectLines.length > 0 ? `Candidate Projects:\n${projectLines.join('\n')}` : 'Candidate has not uploaded projects yet; ask practical role scenarios.',
    `Plan roughly ${session.maxTurns || 5} focused questions total. Ask ONE concise question per turn (2 to 4 spoken sentences max, natural human cadence, no bullet lists or markdown formatting when speaking aloud).`,
    'Give brief encouraging 1-sentence feedback on what was strong or missing in their previous spoken answer before asking a personalized follow-up grounded in what they just said.',
    openingPrompt ? `Start immediately by greeting the candidate briefly and asking this opening question in natural spoken tone: "${openingPrompt}"` : ''
  ].filter(Boolean).join('\n\n');
}

function attachGeminiLiveWebSocket(httpServer) {
  const wss = new WebSocket.Server({ noServer: true });

  httpServer.on('upgrade', (request, socket, head) => {
    try {
      const parsedUrl = new URL(request.url, 'http://localhost');
      if (parsedUrl.pathname !== '/ws/interview-live') {
        return;
      }

      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request, parsedUrl);
      });
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', async (clientWs, _req, parsedUrl) => {
    let geminiWs = null;
    let finalizeTrace = () => {};
    let recordTraceError = () => {};
    const sendToClient = (payload) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    try {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        sendToClient({ type: 'error', message: 'GEMINI_API_KEY is not configured in backend-api/.env' });
        clientWs.close(1011, 'Missing Gemini key');
        return;
      }

      const token = parsedUrl.searchParams.get('token');
      const sessionId = parsedUrl.searchParams.get('sessionId');
      if (!token || !sessionId) {
        sendToClient({ type: 'error', message: 'Authentication token and sessionId are required.' });
        clientWs.close(1008, 'Auth required');
        return;
      }

      const decoded = jwt.verify(token, process.env.JWT_SECRET || 'fallback_secret');
      const userId = decoded.userId || decoded.id || decoded._id;
      if (!userId) {
        throw new Error('Invalid token payload');
      }

      const session = await InterviewSession.findOne({ _id: sessionId, user: userId });
      if (!session) {
        sendToClient({ type: 'error', message: 'Interview session not found.' });
        clientWs.close(1008, 'Session not found');
        return;
      }

      const requestedModel = parsedUrl.searchParams.get('model') || session.liveModel || 'models/gemini-3.8-live';
      const modelId = ALLOWED_MODEL_IDS.has(requestedModel) ? requestedModel : 'models/gemini-3.8-live';
      const requestedVoice = parsedUrl.searchParams.get('voice') || session.voiceName || 'Aoede';
      const voiceName = ALLOWED_VOICE_IDS.has(requestedVoice) ? requestedVoice : 'Aoede';
      const languageMode = parsedUrl.searchParams.get('lang') || session.languageMode || 'MULTILINGUAL';
      const turnControl = parsedUrl.searchParams.get('turnControl') === 'auto' ? 'auto' : 'manual';

      const ctx = await gatherStudentInterviewContext(userId, {
        targetType: session.targetType,
        targetKey: session.targetKey,
        targetRole: session.targetRole
      });

      const systemText = buildInterviewerSystemInstruction(ctx, session, languageMode);
      const geminiUrl = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${encodeURIComponent(apiKey)}`;

      const startedAtMs = Date.now();
      let turnCount = 0;
      let userTurnCount = 0;
      const usageTotals = { input: 0, output: 0, total: 0 };
      let hasUsage = false;
      let lastError = null;
      let traceEnded = false;

      const liveObs = startManualAiObservation({
        name: 'gemini-live-interview',
        feature: 'gemini-live-interview',
        userId: String(userId),
        sessionId: String(sessionId),
        model: modelId,
        asType: 'generation',
        input: {
          sessionId: String(sessionId),
          targetType: session.targetType,
          targetRole: session.targetRole,
          voiceName,
          languageMode,
          turnControl
        },
        metadata: {
          feature: 'gemini-live-interview',
          voiceName,
          languageMode,
          turnControl,
          maxTurns: session.maxTurns || 5
        }
      });

      recordTraceError = (msg) => {
        lastError = msg;
      };

      finalizeTrace = (status, closeCode, closeReason) => {
        if (traceEnded) return;
        traceEnded = true;
        liveObs.update({
          output: {
            status,
            durationMs: Date.now() - startedAtMs,
            turnCount,
            userTurnCount,
            ...(closeCode !== undefined ? { closeCode } : {}),
            ...(closeReason ? { closeReason: String(closeReason).slice(0, 200) } : {})
          },
          ...(hasUsage ? { usageDetails: usageTotals } : {}),
          ...(lastError ? { level: 'ERROR', statusMessage: String(lastError).slice(0, 300) } : {})
        });
        liveObs.end();
      };

      geminiWs = new WebSocket(geminiUrl);

      let setupDone = false;

      geminiWs.on('open', () => {
        const realtimeInputConfig =
          turnControl === 'manual'
            ? { automaticActivityDetection: { disabled: true } }
            : {
                automaticActivityDetection: {
                  disabled: false,
                  silenceDurationMs: 1800
                }
              };

        geminiWs.send(JSON.stringify({
          setup: {
            model: modelId,
            generationConfig: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: {
                    voiceName
                  }
                }
              }
            },
            realtimeInputConfig,
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            systemInstruction: {
              parts: [{ text: systemText }]
            }
          }
        }));
      });

      geminiWs.on('message', (raw) => {
        let msg;
        try {
          msg = JSON.parse(raw.toString());
        } catch {
          return;
        }

        if (msg.usageMetadata) {
          const um = msg.usageMetadata;
          if (typeof um.promptTokenCount === 'number') {
            usageTotals.input = um.promptTokenCount;
            hasUsage = true;
          }
          if (typeof um.responseTokenCount === 'number') {
            usageTotals.output = um.responseTokenCount;
            hasUsage = true;
          }
          if (typeof um.totalTokenCount === 'number') {
            usageTotals.total = um.totalTokenCount;
            hasUsage = true;
          }
        }

        if (msg.setupComplete && !setupDone) {
          setupDone = true;
          sendToClient({
            type: 'ready',
            model: modelId,
            voiceName,
            languageMode,
            turnControl
          });
          geminiWs.send(JSON.stringify({
            clientContent: {
              turns: [
                {
                  role: 'user',
                  parts: [{ text: 'I am ready. Please greet me briefly and ask the first interview question.' }]
                }
              ],
              turnComplete: true
            }
          }));
          return;
        }

        if (msg.serverContent) {
          const sc = msg.serverContent;

          if (sc.interrupted) {
            sendToClient({ type: 'interrupted' });
          }

          if (sc.inputTranscription?.text) {
            sendToClient({ type: 'input_transcript', text: sc.inputTranscription.text });
          }

          if (sc.outputTranscription?.text) {
            sendToClient({ type: 'output_transcript', text: sc.outputTranscription.text });
          }

          if (sc.modelTurn?.parts) {
            for (const part of sc.modelTurn.parts) {
              if (part.inlineData?.data && String(part.inlineData?.mimeType || '').startsWith('audio/')) {
                sendToClient({
                  type: 'audio',
                  mimeType: part.inlineData.mimeType,
                  data: part.inlineData.data
                });
              }
            }
          }

          if (sc.turnComplete) {
            turnCount += 1;
            sendToClient({ type: 'turn_complete' });
          }
        }
      });

      geminiWs.on('close', (code, reason) => {
        const msgText = reason ? reason.toString() : '';
        finalizeTrace('gemini_closed', code, msgText);
        sendToClient({
          type: 'gemini_closed',
          code,
          reason: msgText
        });
        if (clientWs.readyState === WebSocket.OPEN) {
          clientWs.close(1000, 'Upstream closed');
        }
      });

      geminiWs.on('error', (err) => {
        recordTraceError(err.message);
        sendToClient({ type: 'error', message: `Gemini Live connection error: ${err.message}` });
      });

      clientWs.on('message', (raw) => {
        if (!geminiWs || geminiWs.readyState !== WebSocket.OPEN || !setupDone) return;
        let payload;
        try {
          payload = JSON.parse(raw.toString());
        } catch {
          return;
        }

        if (payload.type === 'audio' && payload.data) {
          geminiWs.send(JSON.stringify({
            realtimeInput: {
              audio: {
                mimeType: 'audio/pcm;rate=16000',
                data: payload.data
              }
            }
          }));
        } else if (payload.type === 'activity_start') {
          geminiWs.send(JSON.stringify({ realtimeInput: { activityStart: {} } }));
        } else if (payload.type === 'activity_end') {
          userTurnCount += 1;
          geminiWs.send(JSON.stringify({ realtimeInput: { activityEnd: {} } }));
        } else if (payload.type === 'text_turn' && payload.text) {
          userTurnCount += 1;
          geminiWs.send(JSON.stringify({
            clientContent: {
              turns: [{ role: 'user', parts: [{ text: String(payload.text) }] }],
              turnComplete: true
            }
          }));
        }
      });

      clientWs.on('close', (code, reason) => {
        finalizeTrace('client_closed', code, reason ? reason.toString() : '');
        if (geminiWs && geminiWs.readyState === WebSocket.OPEN) {
          geminiWs.close(1000, 'Client disconnected');
        }
      });
    } catch (err) {
      recordTraceError(err.message || 'Live interview setup failed');
      finalizeTrace('error');
      sendToClient({ type: 'error', message: err.message || 'Live interview setup failed' });
      clientWs.close(1011, 'Setup error');
    }
  });

  return wss;
}

module.exports = {
  getLiveCapabilities,
  attachGeminiLiveWebSocket
};

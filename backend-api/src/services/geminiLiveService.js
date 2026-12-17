const fs = require('fs');
const os = require('os');
const path = require('path');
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
const pendingVoicePreviews = new Map();

const CALM_INDIAN_PACING_RULE =
  'Adopt the calm, warm, unhurried cadence of an experienced Indian HR and technical interviewer: ' +
  'speak at a steady, relaxed pace (noticeably slower than fast US-style speech), enunciate clearly, ' +
  'and pause briefly between sentences without rushing.';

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
      'Conduct this interview primarily in natural, warm Indian conversational Hinglish ' +
      '(Hindi sentence structure with English technical terms like API, React, Docker, database, latency). ' +
      'Understand spoken Hindi, spoken Hinglish, and typed Romanized Hindi (e.g., "maine ye backend Node me banaya hai", "kya kar rahe ho") effortlessly, ' +
      'and always reply in natural conversational Hinglish. Do not penalize language choice; evaluate technical depth and honesty.'
    );
  }
  if (languageMode === 'ENGLISH') {
    return (
      'Conduct the interview in clear, neutral/Indian-friendly professional English suited to technical engineering interviews. ' +
      'Understand Indian English accents effortlessly, and if the candidate occasionally clarifies in Hindi or Romanized Hinglish, ' +
      'understand their meaning smoothly and respond in clear English.'
    );
  }
  return (
    'You are fluent in English, Hindi, and Hinglish. ' +
    'Start in warm, clear Indian English and immediately mirror the candidate: whenever the candidate speaks or types in Hindi or Romanized Hinglish ' +
    '(for example, "maine ye backend Node me banaya hai" or "kya kar rahe ho"), reply naturally in conversational Hinglish instead of staying stuck in formal English. ' +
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
    CALM_INDIAN_PACING_RULE,
    buildLanguageInstruction(languageMode),
    `Target Role: ${ctx.targetRole}`,
    `Strong Skills: ${(ctx.strongSkills || []).slice(0, 8).join(', ') || 'None verified yet'}`,
    `Skill Gaps to Probe Gently: ${(ctx.gaps || []).join(', ') || 'Architecture & edge cases'}`,
    projectLines.length > 0 ? `Candidate Projects:\n${projectLines.join('\n')}` : 'Candidate has not uploaded projects yet; ask practical role scenarios.',
    `Plan roughly ${session.maxTurns || 5} focused questions total. Ask ONE concise question per turn (2 to 4 spoken sentences max, no bullet lists or markdown formatting when speaking aloud).`,
    'Give brief encouraging 1-sentence feedback on what was strong or missing in their previous spoken answer before asking a personalized follow-up grounded in what they just said.',
    openingPrompt ? `Start immediately by greeting the candidate briefly and asking this opening question in natural spoken tone: "${openingPrompt}"` : ''
  ].filter(Boolean).join('\n\n');
}

function createWavBuffer(pcmBuffer, sampleRate = 24000, channels = 1, bitsPerSample = 16) {
  const header = Buffer.alloc(44);
  const byteRate = sampleRate * channels * (bitsPerSample / 8);
  const blockAlign = channels * (bitsPerSample / 8);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcmBuffer.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcmBuffer.length, 40);
  return Buffer.concat([header, pcmBuffer]);
}

const VOICE_PREVIEW_SCRIPTS = {
  Aoede: 'Hi, I am Aoede, your CareerLens interviewer, with a warm and conversational tone. Take your time, and tell me about a project you enjoyed building.',
  Kore: 'Hi, I am Kore, your CareerLens interviewer, with a clear and structured tone. Take your time, and tell me about a project you enjoyed building.',
  Puck: 'Hi, I am Puck, your CareerLens interviewer, with a friendly and upbeat tone. Take your time, and tell me about a project you enjoyed building.',
  Charon: 'Hi, I am Charon, your CareerLens interviewer, with a calm and deep tone. Take your time, and tell me about a project you enjoyed building.',
  Fenrir: 'Hi, I am Fenrir, your CareerLens interviewer, with a crisp technical tone. Take your time, and tell me about a project you enjoyed building.',
  Zephyr: 'Hi, I am Zephyr, your CareerLens interviewer, with a natural and neutral tone. Take your time, and tell me about a project you enjoyed building.'
};

const VOICE_PREVIEW_SYSTEM_INSTRUCTION =
  'You are a voice sample narrator for CareerLens. Speak ONLY the exact quoted sentence provided by the user, ' +
  'word-for-word, in a calm, unhurried Indian interviewer cadence. Never reply to the sentence, never thank the user, and never add any extra words.';

function resolveVoicePreviewPath(voiceName) {
  const uploadsRoot = '/app/uploads';
  const dir = fs.existsSync(uploadsRoot)
    ? path.join(uploadsRoot, 'voice-previews')
    : path.join(os.tmpdir(), 'careerlens-voice-previews');
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, `${voiceName}-v2.wav`);
}

function synthesizeVoicePreviewBuffer(voiceName) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const err = new Error('GEMINI_API_KEY is not configured on this server.');
    err.statusCode = 503;
    return Promise.reject(err);
  }

  const geminiUrl = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${encodeURIComponent(apiKey)}`;
  const modelId = LIVE_MODELS[0].id;

  return new Promise((resolve, reject) => {
    const ws = new WebSocket(geminiUrl);
    const pcmChunks = [];
    let settled = false;
    let setupSent = false;

    const cleanup = () => {
      clearTimeout(timer);
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        try {
          ws.close(1000, 'Preview complete');
        } catch {}
      }
    };

    const fail = (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    const succeed = () => {
      if (settled) return;
      settled = true;
      cleanup();
      if (pcmChunks.length === 0) {
        reject(new Error('Gemini Live returned empty voice preview audio.'));
        return;
      }
      resolve(createWavBuffer(Buffer.concat(pcmChunks), 24000, 1, 16));
    };

    const timer = setTimeout(() => {
      if (pcmChunks.length > 0) {
        succeed();
      } else {
        fail(new Error('Voice preview timed out after 15 seconds.'));
      }
    }, 15000);

    ws.on('open', () => {
      ws.send(JSON.stringify({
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
          systemInstruction: {
            parts: [{ text: VOICE_PREVIEW_SYSTEM_INSTRUCTION }]
          }
        }
      }));
    });

    ws.on('message', (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }

      if (msg.setupComplete && !setupSent) {
        setupSent = true;
        const script = VOICE_PREVIEW_SCRIPTS[voiceName] || VOICE_PREVIEW_SCRIPTS.Aoede;
        ws.send(JSON.stringify({
          clientContent: {
            turns: [
              {
                role: 'user',
                parts: [{
                  text: `Read this exact sentence aloud word-for-word and nothing else: "${script}"`
                }]
              }
            ],
            turnComplete: true
          }
        }));
        return;
      }

      if (msg.serverContent?.modelTurn?.parts) {
        for (const part of msg.serverContent.modelTurn.parts) {
          if (part.inlineData?.data && String(part.inlineData?.mimeType || '').startsWith('audio/')) {
            pcmChunks.push(Buffer.from(part.inlineData.data, 'base64'));
          }
        }
      }

      if (msg.serverContent?.turnComplete) {
        succeed();
      }
    });

    ws.on('error', (err) => {
      fail(new Error(`Gemini Live voice preview error: ${err.message}`));
    });

    ws.on('close', (code, reason) => {
      if (!settled) {
        if (pcmChunks.length > 0) {
          succeed();
        } else {
          fail(new Error(`Voice preview socket closed (${code}): ${reason ? reason.toString() : 'No audio received'}`));
        }
      }
    });
  });
}

async function generateOrGetVoicePreview(voiceName) {
  const cleanVoice = String(voiceName || '').trim();
  if (!ALLOWED_VOICE_IDS.has(cleanVoice)) {
    const err = new Error(`Unsupported voice name: ${cleanVoice}`);
    err.statusCode = 400;
    throw err;
  }

  const cachePath = resolveVoicePreviewPath(cleanVoice);
  try {
    return await fs.promises.readFile(cachePath);
  } catch {}

  if (pendingVoicePreviews.has(cleanVoice)) {
    return pendingVoicePreviews.get(cleanVoice);
  }

  const task = synthesizeVoicePreviewBuffer(cleanVoice)
    .then(async (wavBuffer) => {
      try {
        await fs.promises.writeFile(cachePath, wavBuffer);
      } catch {}
      return wavBuffer;
    })
    .finally(() => {
      pendingVoicePreviews.delete(cleanVoice);
    });

  pendingVoicePreviews.set(cleanVoice, task);
  return task;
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
  attachGeminiLiveWebSocket,
  generateOrGetVoicePreview
};

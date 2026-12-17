import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Briefcase,
  CheckCircle2,
  ExternalLink,
  FolderGit2,
  Globe,
  Info,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  PhoneOff,
  Play,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  VolumeX
} from 'lucide-react';
import { API_BASE, formatDateTime } from '../utils/opportunityHelpers';
import { invalidateWorkspaceCache } from '../utils/workspaceCache';
import { createMicStreamer, createPcmPlayer } from '../utils/geminiLiveAudio';
import './Interviews.css';

const TURN_TYPE_LABELS = {
  PROJECT_DEEP_DIVE: 'Project Deep Dive',
  FOLLOW_UP: 'Dynamic Follow-Up',
  GAP_PROBE: 'Skill Gap Probe',
  ROLE_SCENARIO: 'Role Scenario',
  BEHAVIORAL_STAR: 'Behavioral (STAR)'
};

const DEFAULT_VOICES = [
  { id: 'Aoede', label: 'Aoede — Warm & Conversational' },
  { id: 'Kore', label: 'Kore — Clear & Structured' },
  { id: 'Puck', label: 'Puck — Friendly & Upbeat' },
  { id: 'Charon', label: 'Charon — Calm & Deep' },
  { id: 'Fenrir', label: 'Fenrir — Crisp Technical' },
  { id: 'Zephyr', label: 'Zephyr — Natural Neutral' }
];

const DEFAULT_LANGUAGES = [
  { id: 'MULTILINGUAL', label: 'English + Hindi / Hinglish (Multilingual)' },
  { id: 'HINDI', label: 'Hindi / Hinglish Primary (हिंदी / Hinglish)' },
  { id: 'ENGLISH', label: 'English (Technical Interview)' }
];

const DEFAULT_MODELS = [
  { id: 'models/gemini-3.8-live', label: 'Gemini 3.8 Live (Recommended)' },
  { id: 'models/gemini-3.1-flash-live-preview', label: 'Gemini 3.1 Flash Live (Low Latency)' },
  { id: 'models/gemini-2.5-flash-native-audio-preview-12-2025', label: 'Gemini 2.5 Flash Native Audio' }
];

function buildWsUrl(pathWithQuery) {
  const base = API_BASE || window.location.origin;
  const url = new URL(pathWithQuery, base);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return url.toString();
}

const Interviews = () => {
  const token = localStorage.getItem('token');
  const [searchParams] = useSearchParams();

  const initialTargetType = searchParams.get('targetType') || 'GENERAL';
  const initialTargetKey = searchParams.get('targetKey') || '';
  const sessionParam = searchParams.get('session') || '';

  const [targetType, setTargetType] = useState(initialTargetType);
  const [targetKey, setTargetKey] = useState(initialTargetKey);
  const [customRole, setCustomRole] = useState('');
  const [maxTurns, setMaxTurns] = useState(5);

  const [interviewMode, setInterviewMode] = useState('VOICE');
  const [voiceName, setVoiceName] = useState('Aoede');
  const [languageMode, setLanguageMode] = useState('MULTILINGUAL');
  const [liveModel, setLiveModel] = useState('models/gemini-3.8-live');
  const [turnControl, setTurnControl] = useState('manual');
  const [liveConfig, setLiveConfig] = useState({
    configured: true,
    models: DEFAULT_MODELS,
    voices: DEFAULT_VOICES,
    languages: DEFAULT_LANGUAGES
  });

  const [contextPreview, setContextPreview] = useState(null);
  const [opportunities, setOpportunities] = useState([]);
  const [readinessTargets, setReadinessTargets] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [activeSession, setActiveSession] = useState(null);
  const [answerText, setAnswerText] = useState('');

  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const [liveState, setLiveState] = useState('idle');
  const [aiSpeaking, setAiSpeaking] = useState(false);
  const [isAnswering, setIsAnswering] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [liveMessages, setLiveMessages] = useState([]);
  const [sideNoteText, setSideNoteText] = useState('');
  const [gradingVoice, setGradingVoice] = useState(false);
  const [previewState, setPreviewState] = useState({ voice: '', status: 'idle' });

  const wsRef = useRef(null);
  const playerRef = useRef(null);
  const micRef = useRef(null);
  const currentAiBufRef = useRef('');
  const currentUserBufRef = useRef('');
  const exchangesRef = useRef([]);
  const lastAiPromptRef = useRef('');
  const feedEndRef = useRef(null);
  const previewAudioRef = useRef(null);
  const previewUrlsRef = useRef(new Map());

  const stopVoicePreview = useCallback(() => {
    if (previewAudioRef.current) {
      previewAudioRef.current.onended = null;
      previewAudioRef.current.onerror = null;
      previewAudioRef.current.pause();
      previewAudioRef.current.currentTime = 0;
      previewAudioRef.current = null;
    }
    setPreviewState({ voice: '', status: 'idle' });
  }, []);

  const teardownLiveCall = useCallback(async () => {
    try {
      wsRef.current?.close(1000, 'Ended');
    } catch {}
    wsRef.current = null;

    if (micRef.current) {
      await micRef.current.stop();
      micRef.current = null;
    }
    if (playerRef.current) {
      await playerRef.current.destroy();
      playerRef.current = null;
    }
    setAiSpeaking(false);
    setIsAnswering(false);
    setMicMuted(false);
    setMicLevel(0);
    setLiveState('idle');
  }, []);

  useEffect(() => {
    const cachedUrls = previewUrlsRef.current;
    return () => {
      stopVoicePreview();
      for (const blobUrl of cachedUrls.values()) {
        URL.revokeObjectURL(blobUrl);
      }
      cachedUrls.clear();
      teardownLiveCall();
    };
  }, [stopVoicePreview, teardownLiveCall]);

  useEffect(() => {
    if (liveState === 'idle') return undefined;
    const timer = setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [liveState]);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [liveMessages]);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (targetType) qs.set('targetType', targetType);
      if (targetKey) qs.set('targetKey', targetKey);
      if (customRole.trim()) qs.set('targetRole', customRole.trim());

      const [ctxRes, sessRes, liveRes] = await Promise.all([
        fetch(`${API_BASE}/api/interviews/context?${qs.toString()}`, {
          headers: { Authorization: `Bearer ${token}` }
        }),
        fetch(`${API_BASE}/api/interviews/sessions`, {
          headers: { Authorization: `Bearer ${token}` }
        }),
        fetch(`${API_BASE}/api/interviews/live-config`, {
          headers: { Authorization: `Bearer ${token}` }
        })
      ]);

      const ctxData = await ctxRes.json();
      if (ctxRes.ok && ctxData.success) {
        setContextPreview(ctxData.context || null);
        setOpportunities(ctxData.opportunities || []);
        setReadinessTargets(ctxData.readinessTargets || []);
      }

      const sessData = await sessRes.json();
      if (sessRes.ok && sessData.success) {
        setSessions(sessData.sessions || []);
      }

      const liveData = await liveRes.json().catch(() => ({}));
      if (liveRes.ok && liveData.success) {
        setLiveConfig({
          configured: Boolean(liveData.configured),
          models: liveData.models || DEFAULT_MODELS,
          voices: liveData.voices || DEFAULT_VOICES,
          languages: liveData.languages || DEFAULT_LANGUAGES
        });
      }
    } catch (err) {
      setError(err.message || 'Could not load interview preparation workspace.');
    } finally {
      setLoading(false);
    }
  }, [token, targetType, targetKey, customRole]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  useEffect(() => {
    const onLiveUpdate = () => loadWorkspace();
    window.addEventListener('careerlens:interview_completed', onLiveUpdate);
    return () => window.removeEventListener('careerlens:interview_completed', onLiveUpdate);
  }, [loadWorkspace]);

  const handleOpenSession = useCallback(async (sessionId) => {
    await teardownLiveCall();
    setError('');
    setAnswerText('');
    setLiveMessages([]);
    try {
      const res = await fetch(`${API_BASE}/api/interviews/sessions/${sessionId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setActiveSession(data.session);
      } else {
        setError(data.error || 'Could not load interview session.');
      }
    } catch (err) {
      setError(err.message || 'Network error loading interview session.');
    }
  }, [token, teardownLiveCall]);

  useEffect(() => {
    if (!sessionParam) return;
    handleOpenSession(sessionParam);
  }, [sessionParam, handleOpenSession]);

  const upsertStreamingBubble = (role, chunkText) => {
    setLiveMessages((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.role === role && last.streaming) {
        const next = [...prev];
        next[next.length - 1] = { ...last, text: `${last.text}${chunkText}` };
        return next;
      }
      return [...prev, { id: `${role}_${Date.now()}_${prev.length}`, role, text: chunkText, streaming: true }];
    });
  };

  const finalizeStreamingBubble = (role) => {
    setLiveMessages((prev) => {
      const idx = [...prev].reverse().findIndex((m) => m.role === role && m.streaming);
      if (idx === -1) return prev;
      const realIdx = prev.length - 1 - idx;
      const next = [...prev];
      next[realIdx] = { ...next[realIdx], streaming: false };
      return next;
    });
  };

  const connectLiveInterview = async (session) => {
    await teardownLiveCall();
    setLiveMessages([]);
    setElapsedSec(0);
    currentAiBufRef.current = '';
    currentUserBufRef.current = '';
    exchangesRef.current = [];
    lastAiPromptRef.current = session.turns?.[0]?.prompt || '';
    setLiveState('connecting');

    const player = createPcmPlayer({
      onSpeakingChange: (speaking) => {
        setAiSpeaking(speaking);
      }
    });
    await player.ensureContext();
    playerRef.current = player;

    let mic;
    try {
      mic = await createMicStreamer({
        onAudioChunk: (base64Pcm) => {
          if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
            wsRef.current.send(JSON.stringify({ type: 'audio', data: base64Pcm }));
          }
        },
        onLevel: (lvl) => setMicLevel(lvl)
      });
      mic.setMuted(turnControl === 'manual');
      micRef.current = mic;
      setMicMuted(turnControl === 'manual');
    } catch (micErr) {
      await player.destroy();
      playerRef.current = null;
      setLiveState('idle');
      setError(`Microphone access required for Gemini Live Voice: ${micErr.message}`);
      return;
    }

    const params = new URLSearchParams({
      token,
      sessionId: session._id,
      voice: session.voiceName || voiceName,
      model: session.liveModel || liveModel,
      lang: session.languageMode || languageMode,
      turnControl
    });

    const ws = new WebSocket(buildWsUrl(`/ws/interview-live?${params.toString()}`));
    wsRef.current = ws;

    ws.onmessage = async (event) => {
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }

      if (msg.type === 'ready') {
        setLiveState('ready');
      } else if (msg.type === 'audio' && msg.data) {
        await playerRef.current?.playChunk(msg.data);
      } else if (msg.type === 'interrupted') {
        playerRef.current?.flush();
        finalizeStreamingBubble('ai');
      } else if (msg.type === 'output_transcript' && msg.text) {
        currentAiBufRef.current += msg.text;
        upsertStreamingBubble('ai', msg.text);
      } else if (msg.type === 'input_transcript' && msg.text) {
        currentUserBufRef.current += msg.text;
        upsertStreamingBubble('user', msg.text);
      } else if (msg.type === 'turn_complete') {
        const userAns = currentUserBufRef.current.trim();
        const aiSaid = currentAiBufRef.current.trim();

        if (userAns) {
          exchangesRef.current.push({
            prompt: lastAiPromptRef.current || session.turns?.[0]?.prompt || 'Opening Interview Prompt',
            userAnswer: userAns
          });
          currentUserBufRef.current = '';
          finalizeStreamingBubble('user');
        }
        if (aiSaid) {
          lastAiPromptRef.current = aiSaid;
          currentAiBufRef.current = '';
          finalizeStreamingBubble('ai');
        }
        if (turnControl === 'manual') {
          setLiveState('waiting_user');
        } else {
          setLiveState('listening');
        }
      } else if (msg.type === 'error') {
        setError(msg.message || 'Live interview stream error');
      } else if (msg.type === 'gemini_closed') {
        if (msg.code && msg.code !== 1000) {
          setError(`Live voice channel closed (${msg.code}): ${msg.reason || 'Try switching model or restarting the session.'}`);
        }
      }
    };

    ws.onerror = () => {
      setError('Could not connect WebSocket to Gemini Live backend (/ws/interview-live). Make sure backend-api was restarted.');
      teardownLiveCall();
    };
  };

  const handleToggleVoicePreview = async () => {
    if (previewState.status === 'playing' && previewState.voice === voiceName) {
      stopVoicePreview();
      return;
    }

    stopVoicePreview();
    setError('');
    setPreviewState({ voice: voiceName, status: 'loading' });

    try {
      let blobUrl = previewUrlsRef.current.get(voiceName);
      if (!blobUrl) {
        const res = await fetch(`${API_BASE}/api/interviews/voices/${encodeURIComponent(voiceName)}/preview?v=2`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || 'Could not load voice preview.');
        }
        const blob = await res.blob();
        blobUrl = URL.createObjectURL(blob);
        previewUrlsRef.current.set(voiceName, blobUrl);
      }

      const audio = new Audio(blobUrl);
      previewAudioRef.current = audio;
      audio.onended = () => {
        if (previewAudioRef.current === audio) {
          previewAudioRef.current = null;
          setPreviewState({ voice: '', status: 'idle' });
        }
      };
      audio.onerror = () => {
        if (previewAudioRef.current === audio) {
          previewAudioRef.current = null;
          setPreviewState({ voice: '', status: 'idle' });
        }
        setError('Could not play voice preview audio.');
      };
      setPreviewState({ voice: voiceName, status: 'playing' });
      await audio.play();
    } catch (err) {
      stopVoicePreview();
      setError(err.message || 'Voice preview failed.');
    }
  };

  const handleStartSession = async () => {
    stopVoicePreview();
    setStarting(true);
    setError('');
    setAnswerText('');
    try {
      const res = await fetch(`${API_BASE}/api/interviews/sessions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          targetType,
          targetKey,
          targetRole: customRole.trim(),
          maxTurns,
          mode: interviewMode,
          voiceName,
          languageMode,
          liveModel
        })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || 'Could not start AI interview.');
        return;
      }
      setActiveSession(data.session);
      await loadWorkspace();
      if (interviewMode === 'VOICE') {
        await connectLiveInterview(data.session);
      }
    } catch (err) {
      setError(err.message || 'Failed to start AI interview.');
    } finally {
      setStarting(false);
    }
  };

  const handleStartAnswering = () => {
    playerRef.current?.flush();
    micRef.current?.setMuted(false);
    setMicMuted(false);
    setIsAnswering(true);
    setLiveState('listening');
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'activity_start' }));
    }
  };

  const handleFinishAnswering = () => {
    micRef.current?.flushRemaining();
    micRef.current?.setMuted(true);
    setMicMuted(true);
    setIsAnswering(false);
    setLiveState('thinking');
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'activity_end' }));
    }
  };

  const handleToggleMute = () => {
    const next = !micMuted;
    micRef.current?.setMuted(next);
    setMicMuted(next);
  };

  const handleInterruptAi = () => {
    playerRef.current?.flush();
  };

  const handleSendTextMidCall = (e) => {
    e.preventDefault();
    const txt = sideNoteText.trim();
    if (!txt || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    playerRef.current?.flush();
    currentUserBufRef.current += (currentUserBufRef.current ? ' ' : '') + txt;
    upsertStreamingBubble('user', txt);
    finalizeStreamingBubble('user');
    setSideNoteText('');
    setLiveState('thinking');
    wsRef.current.send(JSON.stringify({ type: 'text_turn', text: txt }));
  };

  const handleEndAndGradeVoice = async () => {
    if (!activeSession) return;
    setGradingVoice(true);
    setError('');

    const leftoverAns = currentUserBufRef.current.trim();
    if (leftoverAns) {
      exchangesRef.current.push({
        prompt: lastAiPromptRef.current || activeSession.turns?.[0]?.prompt || 'Opening Question',
        userAnswer: leftoverAns
      });
      currentUserBufRef.current = '';
    }

    await teardownLiveCall();

    try {
      const res = await fetch(`${API_BASE}/api/interviews/sessions/${activeSession._id}/complete-voice`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          exchanges: exchangesRef.current
        })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || 'Could not evaluate spoken interview.');
        return;
      }
      setActiveSession(data.session);
      invalidateWorkspaceCache(['profile', 'dashboard', 'readiness']);
      await loadWorkspace();
    } catch (err) {
      setError(err.message || 'Network error finishing voice interview.');
    } finally {
      setGradingVoice(false);
    }
  };

  const handleSubmitTurn = async (e, finishEarly = false) => {
    if (e) e.preventDefault();
    if (!activeSession?.activeTurn) return;

    if (!finishEarly && answerText.trim().length < 10) {
      setError('Please write a detailed response (at least 10 characters) before submitting.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const res = await fetch(`${API_BASE}/api/interviews/sessions/${activeSession._id}/answer`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          turnIndex: activeSession.activeTurn.turnIndex,
          answerText: answerText.trim() || 'Ended session early.',
          finishEarly
        })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || 'Could not evaluate answer.');
        return;
      }
      setActiveSession(data.session);
      setAnswerText('');
      if (data.session?.status === 'COMPLETED') {
        invalidateWorkspaceCache(['profile', 'dashboard', 'readiness']);
      }
      await loadWorkspace();
    } catch (err) {
      setError(err.message || 'Network error submitting answer.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAbandon = async (sessionId) => {
    await teardownLiveCall();
    setError('');
    try {
      const res = await fetch(`${API_BASE}/api/interviews/sessions/${sessionId}/abandon`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        if (activeSession?._id === sessionId) {
          setActiveSession(null);
        }
        await loadWorkspace();
      }
    } catch (err) {
      setError(err.message || 'Could not abandon interview.');
    }
  };

  const activeTurn = activeSession?.activeTurn || null;
  const completedTurns = (activeSession?.turns || []).filter((t) => Boolean(t.answeredAt));
  const isVoiceInProgress =
    activeSession &&
    activeSession.mode === 'VOICE' &&
    activeSession.status === 'IN_PROGRESS';

  const mins = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
  const secs = String(elapsedSec % 60).padStart(2, '0');

  const liveStageClass = aiSpeaking
    ? 'is-speaking'
    : isAnswering || liveState === 'listening'
      ? 'is-listening'
      : '';

  const liveStatusLabel = aiSpeaking
    ? 'AI Interviewer Speaking...'
    : liveState === 'connecting'
      ? 'Connecting to Gemini Live Audio...'
      : liveState === 'thinking'
        ? 'AI Evaluating & Responding...'
        : isAnswering || liveState === 'listening'
          ? 'Listening — Take your time (no interruption until Done)'
          : liveState === 'waiting_user' || liveState === 'ready'
            ? 'Your Turn — Click "Start Answering" when ready'
            : 'Voice Session Ready';

  return (
    <div className="ws-page">
      <header className="ws-header">
        <div className="cl-header-copy">
          <span className="cl-kicker">Interview Preparation</span>
          <h1 className="cl-title">AI Interview Practice</h1>
          <p className="cl-subtitle">
            Real-time spoken mock interviews powered by Gemini Live native voices in English, Hindi, and Hinglish — grounded in your real projects and skill gaps.
          </p>
        </div>

        <div className="cl-header-actions">
          {activeSession && (
            <button
              type="button"
              onClick={async () => {
                await teardownLiveCall();
                setActiveSession(null);
                setAnswerText('');
                setLiveMessages([]);
              }}
              className="cl-btn cl-btn-secondary"
            >
              <RotateCcw size={14} /> New Interview Setup
            </button>
          )}
        </div>
      </header>

      {error && (
        <div className="ws-band">
          <div style={{
            padding: '10px 14px',
            borderRadius: '6px',
            background: 'var(--status-error-bg)',
            border: '1px solid var(--status-error-border)',
            color: 'var(--status-error-text)',
            fontSize: '0.82rem',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}>
            <AlertTriangle size={15} />
            <span>{error}</span>
          </div>
        </div>
      )}

      <div className="ws-split-shell">
        <div className="ws-split-primary">
          {!activeSession ? (
            <section className="ws-pane-block" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div className="cl-section-header">
                <h2 className="cl-section-title">
                  <Sparkles size={16} color="var(--accent-status)" />
                  Configure Personalized Interview
                </h2>
                <span className="cl-badge cl-badge-success">
                  {liveConfig.configured ? 'Gemini Live Ready' : 'API Key Missing'}
                </span>
              </div>

              <div className="iv-mode-switch" role="group" aria-label="Interview format">
                <button
                  type="button"
                  className="iv-mode-card"
                  aria-pressed={interviewMode === 'VOICE'}
                  onClick={() => setInterviewMode('VOICE')}
                >
                  <span className="iv-mode-title">
                    <Mic size={16} color="var(--accent-status)" aria-hidden="true" />
                    Spoken Live Interview (Gemini Audio)
                  </span>
                  <span className="iv-mode-desc">
                    Realistic voice conversation using Gemini Live voices with multilingual Hindi/English/Hinglish and hold-to-finish control.
                  </span>
                </button>

                <button
                  type="button"
                  className="iv-mode-card"
                  aria-pressed={interviewMode === 'TEXT'}
                  onClick={() => setInterviewMode('TEXT')}
                >
                  <span className="iv-mode-title">
                    <MessageSquare size={16} aria-hidden="true" />
                    Written Practice
                  </span>
                  <span className="iv-mode-desc">
                    Text-only step-by-step mock interview without microphone or audio playback.
                  </span>
                </button>
              </div>

              <div className="ws-subsurface" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '12px' }}>
                <div>
                  <label htmlFor="iv-language" style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>
                    <Globe size={12} aria-hidden="true" /> Spoken / Practice Language
                  </label>
                  <select
                    id="iv-language"
                    className="cl-select"
                    value={languageMode}
                    onChange={(e) => setLanguageMode(e.target.value)}
                  >
                    {liveConfig.languages.map((l) => (
                      <option key={l.id} value={l.id}>{l.label}</option>
                    ))}
                  </select>
                </div>

                {interviewMode === 'VOICE' && (
                  <>
                    <div>
                      <label htmlFor="iv-voice" style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>
                        <Volume2 size={12} aria-hidden="true" /> Interviewer Voice (Gemini Live)
                      </label>
                      <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                        <select
                          id="iv-voice"
                          className="cl-select"
                          style={{ flex: 1, minWidth: 0 }}
                          value={voiceName}
                          onChange={(e) => {
                            stopVoicePreview();
                            setVoiceName(e.target.value);
                          }}
                        >
                          {liveConfig.voices.map((v) => (
                            <option key={v.id} value={v.id}>{v.label}</option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={handleToggleVoicePreview}
                          disabled={previewState.status === 'loading'}
                          className="cl-btn cl-btn-sm cl-btn-secondary"
                          title={previewState.status === 'playing' ? 'Stop voice preview' : `Preview ${voiceName}`}
                          aria-label={previewState.status === 'playing' ? `Stop ${voiceName} preview` : `Preview ${voiceName} voice`}
                        >
                          {previewState.status === 'loading' && previewState.voice === voiceName ? (
                            <Loader2 size={13} className="cl-spin" aria-hidden="true" />
                          ) : previewState.status === 'playing' && previewState.voice === voiceName ? (
                            <Square size={12} aria-hidden="true" />
                          ) : (
                            <Play size={13} aria-hidden="true" />
                          )}
                          <span>
                            {previewState.status === 'loading' && previewState.voice === voiceName
                              ? 'Loading'
                              : previewState.status === 'playing' && previewState.voice === voiceName
                                ? 'Stop'
                                : 'Preview'}
                          </span>
                        </button>
                      </div>
                    </div>

                    <div>
                      <label htmlFor="iv-model" style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>
                        Gemini Live Model
                      </label>
                      <select
                        id="iv-model"
                        className="cl-select"
                        value={liveModel}
                        onChange={(e) => setLiveModel(e.target.value)}
                      >
                        {liveConfig.models.map((m) => (
                          <option key={m.id} value={m.id}>{m.label}</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label htmlFor="iv-turn-ctrl" style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>
                        Turn Timing (Filler Pauses)
                      </label>
                      <select
                        id="iv-turn-ctrl"
                        className="cl-select"
                        value={turnControl}
                        onChange={(e) => setTurnControl(e.target.value)}
                      >
                        <option value="manual">Done Speaking Button (Ignores &quot;umm / ahh&quot; pauses)</option>
                        <option value="auto">Auto Pause Detection (1.8s silence)</option>
                      </select>
                    </div>
                  </>
                )}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>
                    Interview Focus Target
                  </label>
                  <select
                    className="cl-select"
                    value={targetType}
                    onChange={(e) => {
                      setTargetType(e.target.value);
                      setTargetKey('');
                    }}
                  >
                    <option value="GENERAL">General / Target Role Profile</option>
                    <option value="OPPORTUNITY">Specific Saved Job Opportunity</option>
                    <option value="ROLE">Readiness Target Role</option>
                  </select>
                </div>

                {targetType === 'OPPORTUNITY' && (
                  <div>
                    <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>
                      Select Saved Job
                    </label>
                    <select
                      className="cl-select"
                      value={targetKey}
                      onChange={(e) => setTargetKey(e.target.value)}
                    >
                      <option value="">Choose an opportunity...</option>
                      {opportunities.map((o) => (
                        <option key={o._id} value={o._id}>
                          {o.title} — {o.company}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {targetType === 'ROLE' && (
                  <div>
                    <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>
                      Select Readiness Role
                    </label>
                    <select
                      className="cl-select"
                      value={targetKey}
                      onChange={(e) => setTargetKey(e.target.value)}
                    >
                      <option value="">Choose a evaluated role...</option>
                      {readinessTargets.map((r) => (
                        <option key={r.targetKey} value={r.targetKey}>
                          {r.targetLabel || r.targetKey} ({r.overallScore}%)
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {targetType === 'GENERAL' && (
                  <div>
                    <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>
                      Target Role Override (optional)
                    </label>
                    <input
                      type="text"
                      className="cl-input"
                      placeholder={contextPreview?.targetRole || 'e.g. Backend Engineer'}
                      value={customRole}
                      onChange={(e) => setCustomRole(e.target.value)}
                    />
                  </div>
                )}
              </div>

              {loading ? (
                <div className="ws-subsurface" style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  Loading your projects, skills, and gap profile...
                </div>
              ) : contextPreview && (
                <div className="ws-subsurface" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-primary)', textTransform: 'uppercase' }}>
                    Interview Personalization Basis
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '10px', fontSize: '0.76rem' }}>
                    <div>
                      <div style={{ fontWeight: 700, color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '5px', marginBottom: '4px' }}>
                        <FolderGit2 size={13} /> Your Projects ({contextPreview.studentProjects?.length || 0})
                      </div>
                      {contextPreview.studentProjects?.length > 0 ? (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                          {contextPreview.studentProjects.slice(0, 4).map((p) => (
                            <span key={p.title} className="cl-badge cl-badge-neutral">{p.title}</span>
                          ))}
                        </div>
                      ) : (
                        <span style={{ color: 'var(--text-muted)' }}>No projects added yet; will focus on role scenarios.</span>
                      )}
                    </div>

                    <div>
                      <div style={{ fontWeight: 700, color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '5px', marginBottom: '4px' }}>
                        <Briefcase size={13} /> Targeted Gap Areas ({contextPreview.gaps?.length || 0})
                      </div>
                      {contextPreview.gaps?.length > 0 ? (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                          {contextPreview.gaps.map((g) => (
                            <span key={g} className="cl-badge cl-badge-warn">{g}</span>
                          ))}
                        </div>
                      ) : (
                        <span style={{ color: 'var(--text-muted)' }}>Will probe architecture &amp; edge cases across core skills.</span>
                      )}
                    </div>
                  </div>
                </div>
              )}

              <div className="ws-subsurface" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Interview Depth:</span>
                  <select
                    value={maxTurns}
                    onChange={(e) => setMaxTurns(Number(e.target.value))}
                    className="cl-select"
                    style={{ width: 'auto' }}
                  >
                    <option value={4}>4 Questions (Focused)</option>
                    <option value={5}>5 Questions (Standard)</option>
                    <option value={6}>6 Questions (Extended)</option>
                  </select>
                </div>

                <button
                  type="button"
                  onClick={handleStartSession}
                  disabled={starting || (interviewMode === 'VOICE' && !liveConfig.configured)}
                  className="cl-btn cl-btn-primary"
                >
                  {interviewMode === 'VOICE' ? <Mic size={14} /> : <Play size={14} />}
                  {starting
                    ? 'Preparing Interview...'
                    : interviewMode === 'VOICE'
                      ? 'Start Live Voice Interview'
                      : 'Start Written Interview'}
                </button>
              </div>
            </section>
          ) : isVoiceInProgress ? (
            <section className="ws-pane-block" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div className="cl-match-hero" style={{ marginBottom: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                  <div>
                    <div style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                      {activeSession.title}
                    </div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                      Voice: {activeSession.voiceName || voiceName} • Language: {activeSession.languageMode || languageMode} • {mins}:{secs}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span className="cl-badge cl-badge-success">LIVE AUDIO</span>
                  </div>
                </div>
              </div>

              {liveState === 'idle' ? (
                <div className="ws-subsurface" style={{ display: 'flex', flexDirection: 'column', gap: '12px', alignItems: 'center', textAlign: 'center', padding: '24px' }}>
                  <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', margin: 0 }}>
                    Ready to connect your microphone to Gemini Live voice <strong>{activeSession.voiceName || voiceName}</strong>.
                  </p>
                  <button
                    type="button"
                    className="cl-btn cl-btn-primary"
                    onClick={() => connectLiveInterview(activeSession)}
                  >
                    <Mic size={15} /> Connect Microphone &amp; Start Call
                  </button>
                </div>
              ) : (
                <>
                  <div className={`iv-voice-stage ${liveStageClass}`}>
                    <div className="iv-orb-wrap" aria-hidden="true">
                      <span className="iv-orb-ring outer" />
                      <span className="iv-orb-ring inner" />
                      <span className="iv-orb-core">
                        {aiSpeaking ? <Volume2 size={28} /> : isAnswering ? <Mic size={28} /> : <Sparkles size={26} />}
                      </span>
                    </div>

                    <div className="iv-state-pill" aria-live="polite">
                      {liveStatusLabel}
                    </div>

                    <div className="iv-mic-meter" aria-label="Microphone audio level">
                      <div
                        className="iv-mic-meter-fill"
                        style={{ width: `${Math.round(micLevel * 100)}%` }}
                      />
                    </div>

                    <div className="iv-call-controls">
                      {turnControl === 'manual' ? (
                        isAnswering ? (
                          <button
                            type="button"
                            className="cl-btn cl-btn-primary"
                            onClick={handleFinishAnswering}
                            style={{ backgroundColor: '#15803d', borderColor: '#15803d', color: '#ffffff' }}
                          >
                            <CheckCircle2 size={15} /> Done Speaking — Submit Answer
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="cl-btn cl-btn-primary"
                            onClick={handleStartAnswering}
                            disabled={liveState === 'connecting' || liveState === 'thinking'}
                          >
                            <Mic size={15} /> Start Answering
                          </button>
                        )
                      ) : (
                        <button
                          type="button"
                          className="cl-btn cl-btn-secondary"
                          aria-pressed={micMuted}
                          onClick={handleToggleMute}
                        >
                          {micMuted ? <MicOff size={15} /> : <Mic size={15} />}
                          {micMuted ? 'Unmute Mic' : 'Mute Mic'}
                        </button>
                      )}

                      {turnControl === 'manual' && isAnswering && (
                        <button
                          type="button"
                          className="cl-btn cl-btn-secondary"
                          aria-pressed={micMuted}
                          onClick={handleToggleMute}
                        >
                          {micMuted ? <MicOff size={15} /> : <Mic size={15} />}
                          {micMuted ? 'Resume Mic' : 'Pause Mic (Keep Turn)'}
                        </button>
                      )}

                      {aiSpeaking && (
                        <button
                          type="button"
                          className="cl-btn cl-btn-secondary"
                          onClick={handleInterruptAi}
                        >
                          <VolumeX size={15} /> Interrupt AI
                        </button>
                      )}

                      <button
                        type="button"
                        className="cl-btn cl-btn-danger"
                        onClick={handleEndAndGradeVoice}
                        disabled={gradingVoice}
                      >
                        {gradingVoice ? <Loader2 size={15} className="cl-spin" /> : <PhoneOff size={15} />}
                        {gradingVoice ? 'Grading Interview...' : 'End & Grade Interview'}
                      </button>
                    </div>

                    {turnControl === 'manual' && (
                      <p style={{ margin: 0, fontSize: '0.74rem', color: 'var(--text-muted)', maxWidth: '54ch' }}>
                        Manual turn mode active: feel free to think, say &quot;umm&quot;, or speak in Hindi/Hinglish/English — the AI waits until you press <strong>Done Speaking — Submit Answer</strong>.
                      </p>
                    )}
                  </div>

                  <div className="iv-transcript-feed" aria-live="polite" aria-label="Live conversation transcript">
                    {liveMessages.length === 0 ? (
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', textAlign: 'center', padding: '12px' }}>
                        Live transcript captions in English / Hindi will appear here as you speak...
                      </div>
                    ) : (
                      liveMessages.map((m) => (
                        <div key={m.id} className={`iv-bubble ${m.role === 'ai' ? 'ai' : 'user'}`}>
                          <span className="iv-bubble-who">{m.role === 'ai' ? 'AI Interviewer' : 'You'}</span>
                          <span>{m.text}</span>
                        </div>
                      ))
                    )}
                    <div ref={feedEndRef} />
                  </div>

                  <form onSubmit={handleSendTextMidCall} style={{ display: 'flex', gap: '8px' }}>
                    <input
                      type="text"
                      className="cl-input"
                      placeholder="Optional: type or paste a technical term/snippet during the voice call..."
                      value={sideNoteText}
                      onChange={(e) => setSideNoteText(e.target.value)}
                    />
                    <button type="submit" className="cl-btn cl-btn-secondary" disabled={!sideNoteText.trim()}>
                      <Send size={14} /> Send
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAbandon(activeSession._id)}
                      className="cl-btn cl-btn-secondary"
                      title="Discard interview without saving"
                    >
                      <Square size={13} /> Abandon
                    </button>
                  </form>
                </>
              )}
            </section>
          ) : (
            <section className="ws-pane-block" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div className="cl-match-hero" style={{ marginBottom: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                  <div>
                    <div style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                      {activeSession.title}
                    </div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                      Turn {Math.min(activeSession.answeredCount + (activeTurn ? 1 : 0), activeSession.maxTurns)} of {activeSession.maxTurns} • Role: {activeSession.targetRole}
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontSize: '1.3rem', fontWeight: 800, color: activeSession.overallScore >= 70 ? 'var(--accent-status)' : 'var(--status-warn-text)' }}>
                      {activeSession.overallScore}%
                    </span>
                    <span className={`cl-badge ${activeSession.status === 'COMPLETED' ? 'cl-badge-success' : 'cl-badge-warn'}`}>
                      {activeSession.status}
                    </span>
                  </div>
                </div>

                {activeSession.status === 'COMPLETED' && activeSession.evidenceWritten && (
                  <div style={{
                    padding: '9px 12px',
                    borderRadius: '6px',
                    background: 'var(--status-success-bg)',
                    border: '1px solid var(--status-success-border)',
                    color: 'var(--status-success-text)',
                    fontSize: '0.76rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '8px'
                  }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}>
                      <ShieldCheck size={15} />
                      AI Practice evidence recorded in your Skill Graph (clearly labeled as practice, not formal certification).
                    </span>
                    <div style={{ display: 'flex', gap: '10px' }}>
                      <Link to="/profile?tab=Skills" className="dash-text-link" style={{ fontSize: '0.74rem', fontWeight: 700 }}>
                        Skill Graph <ExternalLink size={11} />
                      </Link>
                      <Link to="/readiness" className="dash-text-link" style={{ fontSize: '0.74rem', fontWeight: 700 }}>
                        Readiness <ExternalLink size={11} />
                      </Link>
                    </div>
                  </div>
                )}
              </div>

              {completedTurns.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  {completedTurns.map((t) => {
                    const ev = t.evaluation || {};
                    const crit = ev.criteriaScores || {};
                    return (
                      <div key={t.turnIndex} className="ws-subsurface" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                            <span className="cl-badge cl-badge-neutral">Turn {t.turnIndex}</span>
                            <span className="cl-badge cl-badge-neutral">{TURN_TYPE_LABELS[t.turnType] || t.turnType}</span>
                            {t.focusSkill && <span className="cl-badge cl-badge-success">{t.focusSkill}</span>}
                            {t.projectTitle && <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Project: {t.projectTitle}</span>}
                          </div>
                          <span style={{ fontWeight: 700, fontSize: '0.84rem', color: (ev.evaluationScore || 0) >= 0.7 ? 'var(--accent-status)' : 'var(--status-warn-text)' }}>
                            {Math.round((ev.evaluationScore || 0) * 100)}%
                          </span>
                        </div>

                        <div style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                          {t.prompt}
                        </div>

                        <div style={{
                          padding: '8px 10px',
                          borderRadius: '6px',
                          background: 'var(--bg-surface)',
                          borderLeft: '2px solid var(--accent-status)',
                          fontSize: '0.78rem',
                          color: 'var(--text-secondary)',
                          whiteSpace: 'pre-wrap'
                        }}>
                          <strong style={{ color: 'var(--text-primary)' }}>Your Answer: </strong>
                          {t.userAnswer}
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(125px, 1fr))', gap: '6px', fontSize: '0.7rem' }}>
                          {[
                            ['Technical Depth', crit.technicalDepth],
                            ['Evidence Grounding', crit.evidenceGrounding],
                            ['Trade-offs & Edges', crit.tradeoffsAndEdgeCases],
                            ['Clarity & Structure', crit.clarityAndStructure]
                          ].map(([lbl, val]) => (
                            <div key={lbl} style={{ padding: '5px 8px', borderRadius: '5px', background: 'var(--bg-surface)', border: '1px solid var(--line-subtle)' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)', marginBottom: '3px' }}>
                                <span>{lbl}</span>
                                <strong style={{ color: 'var(--text-primary)' }}>{val ?? 0}%</strong>
                              </div>
                              <div className="cl-skill-meter" style={{ height: '4px' }}>
                                <div
                                  className={`cl-skill-meter-fill ${(val ?? 0) >= 65 ? 'strong' : (val ?? 0) >= 40 ? 'weak' : 'gap'}`}
                                  style={{ width: `${Math.max(5, val ?? 0)}%` }}
                                />
                              </div>
                            </div>
                          ))}
                        </div>

                        {ev.actionableFeedback && (
                          <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                            <strong style={{ color: 'var(--text-primary)' }}>Feedback: </strong>
                            {ev.actionableFeedback}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {activeSession.status === 'IN_PROGRESS' && activeTurn && (
                <form onSubmit={(e) => handleSubmitTurn(e, false)} className="ws-subsurface" style={{ borderColor: 'var(--accent-status)', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                    <span className="cl-badge cl-badge-warn">Active Turn {activeTurn.turnIndex}</span>
                    <span className="cl-badge cl-badge-neutral">{TURN_TYPE_LABELS[activeTurn.turnType] || activeTurn.turnType}</span>
                    {activeTurn.focusSkill && <span className="cl-badge cl-badge-success">{activeTurn.focusSkill}</span>}
                    {activeTurn.projectTitle && (
                      <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Project: {activeTurn.projectTitle}</span>
                    )}
                  </div>

                  <div style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1.5 }}>
                    {activeTurn.prompt}
                  </div>

                  {activeTurn.criteriaFocus?.length > 0 && (
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                      <span>Evaluated on:</span>
                      {activeTurn.criteriaFocus.map((c) => (
                        <span key={c} className="cl-badge cl-badge-neutral" style={{ fontSize: '0.66rem' }}>{c}</span>
                      ))}
                    </div>
                  )}

                  <textarea
                    rows={5}
                    className="cl-textarea"
                    placeholder="Answer as you would to an interviewer—mention specific architecture, trade-offs, failure handling, and project examples..."
                    value={answerText}
                    onChange={(e) => setAnswerText(e.target.value)}
                  />

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <button
                        type="button"
                        onClick={() => handleAbandon(activeSession._id)}
                        className="cl-btn cl-btn-xs cl-btn-secondary"
                      >
                        <Trash2 size={12} /> Abandon
                      </button>
                      {completedTurns.length >= 1 && (
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => handleSubmitTurn(null, true)}
                          className="cl-btn cl-btn-xs cl-btn-secondary"
                        >
                          Submit &amp; Finish Now
                        </button>
                      )}
                    </div>

                    <button type="submit" disabled={submitting} className="cl-btn cl-btn-primary">
                      <Send size={13} />
                      {submitting ? 'Evaluating Response...' : 'Submit Answer'}
                    </button>
                  </div>
                </form>
              )}

              {activeSession.status === 'COMPLETED' && (
                <div className="ws-subsurface" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <h3 style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                    Recommended Next Preparation
                  </h3>
                  <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: '5px' }}>
                    {(activeSession.recommendedPreparation || []).map((rec, i) => (
                      <li key={i}>{rec}</li>
                    ))}
                  </ul>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '6px', marginTop: '4px' }}>
                    <Info size={13} />
                    AI practice results inform preparation priorities and confidence signals without overstating production mastery.
                  </div>
                </div>
              )}
            </section>
          )}
        </div>

        <aside className="ws-split-secondary job-detail-rail">
          <section className="ws-pane-block">
            <div className="cl-section-header">
              <h3 style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <MessageSquare size={15} /> Interview History ({sessions.length})
              </h3>
              <button type="button" onClick={loadWorkspace} className="cl-btn cl-btn-xs cl-btn-secondary">
                <RefreshCw size={12} />
              </button>
            </div>

            {sessions.length === 0 ? (
              <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                No AI interview sessions yet. Configure a target role or opportunity on the left to start practicing.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {sessions.map((s) => {
                  const isCurrent = activeSession?._id === s._id;
                  return (
                    <div
                      key={s._id}
                      onClick={() => handleOpenSession(s._id)}
                      className="ws-subsurface"
                      style={{
                        cursor: 'pointer',
                        borderColor: isCurrent ? 'var(--accent-status)' : undefined,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '4px'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                        <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-primary)' }}>{s.title}</span>
                        <span className={`cl-badge ${s.status === 'COMPLETED' ? 'cl-badge-success' : 'cl-badge-warn'}`} style={{ fontSize: '0.64rem' }}>
                          {s.status === 'IN_PROGRESS' ? `Resume (${s.answeredCount}/${s.maxTurns})` : `${s.overallScore}%`}
                        </span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                        <span>{formatDateTime(s.createdAt)}</span>
                        <span>{s.mode === 'VOICE' ? `Voice (${s.voiceName || 'Aoede'})` : 'Written'}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
};

export default Interviews;

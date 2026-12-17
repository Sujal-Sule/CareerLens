const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const aiQuotaLimiter = require('../middleware/aiQuotaLimiter');
const {
  getInterviewContextPreview,
  startInterviewSession,
  submitInterviewTurn,
  completeVoiceSession,
  listInterviewSessions,
  getInterviewSession,
  abandonInterviewSession
} = require('../services/interviewService');
const { getLiveCapabilities, generateOrGetVoicePreview } = require('../services/geminiLiveService');

router.get('/live-config', auth, (req, res) => {
  res.json({ success: true, ...getLiveCapabilities() });
});

router.get('/voices/:voiceName/preview', auth, async (req, res) => {
  try {
    const wavBuffer = await generateOrGetVoicePreview(req.params.voiceName);
    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Cache-Control', 'public, max-age=604800');
    res.send(wavBuffer);
  } catch (err) {
    res.status(err.statusCode || 500).json({ success: false, error: err.message || 'Voice preview failed.' });
  }
});

router.get('/context', auth, async (req, res, next) => {
  try {
    const data = await getInterviewContextPreview(req.user._id, {
      targetType: req.query.targetType || 'GENERAL',
      targetKey: req.query.targetKey || '',
      targetRole: req.query.targetRole || ''
    });
    res.json({ success: true, ...data });
  } catch (err) {
    next(err);
  }
});

router.get('/sessions', auth, async (req, res, next) => {
  try {
    const sessions = await listInterviewSessions(req.user._id);
    res.json({ success: true, sessions });
  } catch (err) {
    next(err);
  }
});

router.get('/sessions/:id', auth, async (req, res, next) => {
  try {
    const session = await getInterviewSession(req.user._id, req.params.id);
    if (!session) {
      return res.status(404).json({ success: false, error: 'Interview session not found.' });
    }
    res.json({ success: true, session });
  } catch (err) {
    next(err);
  }
});

router.post('/sessions', auth, aiQuotaLimiter('INTERVIEW', 5), async (req, res, next) => {
  try {
    const {
      targetType,
      targetKey,
      targetRole,
      maxTurns,
      mode,
      voiceName,
      languageMode,
      liveModel
    } = req.body || {};
    const session = await startInterviewSession(req.user._id, {
      targetType,
      targetKey,
      targetRole,
      maxTurns,
      mode,
      voiceName,
      languageMode,
      liveModel
    });
    res.status(201).json({ success: true, session });
  } catch (err) {
    next(err);
  }
});

router.post('/sessions/:id/complete-voice', auth, async (req, res) => {
  try {
    const { exchanges } = req.body || {};
    const result = await completeVoiceSession(req.user._id, req.params.id, exchanges);
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.post('/sessions/:id/answer', auth, async (req, res) => {
  try {
    const { turnIndex, answerText, finishEarly } = req.body || {};
    const result = await submitInterviewTurn(req.user._id, req.params.id, {
      turnIndex,
      answerText,
      finishEarly
    });
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.post('/sessions/:id/abandon', auth, async (req, res) => {
  try {
    const session = await abandonInterviewSession(req.user._id, req.params.id);
    res.json({ success: true, session });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

module.exports = router;

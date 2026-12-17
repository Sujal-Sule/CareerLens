const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const aiQuotaLimiter = require('../middleware/aiQuotaLimiter');
const {
  getAssessmentRecommendations,
  startAssessmentSession,
  submitAssessmentAnswer,
  listAssessmentSessions,
  getAssessmentSession,
  abandonAssessmentSession
} = require('../services/assessmentService');

router.get('/recommendations', auth, async (req, res, next) => {
  try {
    const recommendations = await getAssessmentRecommendations(req.user._id, {
      targetType: req.query.targetType || '',
      targetKey: req.query.targetKey || ''
    });
    res.json({ success: true, recommendations });
  } catch (err) {
    next(err);
  }
});

router.get('/sessions', auth, async (req, res, next) => {
  try {
    const sessions = await listAssessmentSessions(req.user._id);
    res.json({ success: true, sessions });
  } catch (err) {
    next(err);
  }
});

router.get('/sessions/:id', auth, async (req, res, next) => {
  try {
    const session = await getAssessmentSession(req.user._id, req.params.id);
    if (!session) {
      return res.status(404).json({ success: false, error: 'Assessment session not found.' });
    }
    res.json({ success: true, session });
  } catch (err) {
    next(err);
  }
});

router.post('/sessions', auth, aiQuotaLimiter('ASSESSMENT', 10), async (req, res, next) => {
  try {
    const { title, targetType, targetKey, skills, maxQuestions } = req.body || {};
    const session = await startAssessmentSession(req.user._id, {
      title,
      targetType,
      targetKey,
      skills,
      maxQuestions
    });
    res.status(201).json({ success: true, session });
  } catch (err) {
    next(err);
  }
});

router.post('/sessions/:id/answer', auth, async (req, res, next) => {
  try {
    const { questionId, selectedOptionIndex, answerText } = req.body || {};
    const result = await submitAssessmentAnswer(req.user._id, req.params.id, {
      questionId,
      selectedOptionIndex,
      answerText
    });
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.post('/sessions/:id/abandon', auth, async (req, res) => {
  try {
    const session = await abandonAssessmentSession(req.user._id, req.params.id);
    res.json({ success: true, session });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

module.exports = router;

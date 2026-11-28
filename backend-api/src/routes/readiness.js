const express = require('express');
const auth = require('../middleware/auth');
const {
  evaluateAndGetOverview,
  getReadinessOverview,
  updateRoadmapStep
} = require('../services/readinessService');
const ReadinessSnapshot = require('../models/ReadinessSnapshot');

const router = express.Router();

router.get('/', auth, async (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  try {
    const { targetType, targetKey } = req.query || {};
    const overview = await getReadinessOverview(req.user._id, { targetType, targetKey });
    res.json({ success: true, ...overview });
  } catch (err) {
    next(err);
  }
});

router.post('/evaluate', auth, async (req, res, next) => {
  try {
    const { targetType, targetKey } = req.body || {};
    const triggerReason = targetType || targetKey ? 'ROLE_CHANGE' : 'MANUAL';
    const overview = await evaluateAndGetOverview(req.user._id, {
      targetType,
      targetKey,
      triggerReason
    });
    res.json({ success: true, ...overview });
  } catch (err) {
    next(err);
  }
});

router.patch('/roadmap/:stepKey', auth, async (req, res, next) => {
  try {
    const stepKey = decodeURIComponent(req.params.stepKey);
    const { status, completed, notes } = req.body || {};
    const result = await updateRoadmapStep(req.user._id, stepKey, { status, completed, notes });
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.get('/snapshots', auth, async (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  try {
    const snapshots = await ReadinessSnapshot.find({ user: req.user._id })
      .sort({ recordedAt: -1 })
      .limit(20)
      .lean();
    res.json({ success: true, snapshots });
  } catch (err) {
    next(err);
  }
});

module.exports = router;


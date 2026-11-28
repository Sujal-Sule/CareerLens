const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const {
  refreshDiscoveredJobsFeed,
  getDiscoveredRecommendations,
  importDiscoveredJobToInbox,
  getMarketIntelligence
} = require('../services/discoveryService');
const { getProgressAnalytics } = require('../services/analyticsService');

router.get('/discovery', auth, async (req, res, next) => {
  try {
    const result = await getDiscoveredRecommendations(req.user._id, {
      search: req.query.search || '',
      remoteOnly: req.query.remoteOnly === 'true'
    });
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
});

router.post('/discovery/refresh', auth, async (req, res, next) => {
  try {
    const refreshStats = await refreshDiscoveredJobsFeed();
    const result = await getDiscoveredRecommendations(req.user._id, {});
    res.json({ success: true, refreshStats, ...result });
  } catch (err) {
    next(err);
  }
});

router.post('/discovery/:id/import', auth, async (req, res, next) => {
  try {
    const result = await importDiscoveredJobToInbox(req.user._id, req.params.id);
    res.status(result.isDuplicate ? 200 : 202).json(result);
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.get('/market', auth, async (req, res, next) => {
  try {
    const data = await getMarketIntelligence(req.user._id);
    res.json({ success: true, ...data });
  } catch (err) {
    next(err);
  }
});

router.get('/analytics', auth, async (req, res, next) => {
  try {
    const analytics = await getProgressAnalytics(req.user._id);
    res.json({ success: true, analytics });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

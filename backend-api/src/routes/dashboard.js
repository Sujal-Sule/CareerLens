const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const auth = require('../middleware/auth');
const Notification = require('../models/Notification');
const { getDashboardSummary } = require('../services/dashboardService');

router.get('/summary', auth, async (req, res, next) => {
  try {
    const summary = await getDashboardSummary(req.user._id);
    res.json({ success: true, ...summary });
  } catch (err) {
    next(err);
  }
});

router.get('/notifications', auth, async (req, res, next) => {
  try {
    const { unreadOnly, limit = 20 } = req.query;
    const filter = { user: req.user._id };
    if (unreadOnly === 'true') filter.read = false;
    const safeLimit = Math.min(50, Math.max(1, parseInt(limit, 10) || 20));
    const [notifications, unreadCount] = await Promise.all([
      Notification.find(filter).sort({ createdAt: -1 }).limit(safeLimit),
      Notification.countDocuments({ user: req.user._id, read: false })
    ]);
    res.json({ success: true, unreadCount, notifications });
  } catch (err) {
    next(err);
  }
});

router.patch('/notifications/read-all', auth, async (req, res, next) => {
  try {
    const result = await Notification.updateMany(
      { user: req.user._id, read: false },
      { $set: { read: true } }
    );
    res.json({ success: true, modifiedCount: result.modifiedCount || 0 });
  } catch (err) {
    next(err);
  }
});

router.patch('/notifications/:id/read', auth, async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({ success: false, error: 'Notification not found' });
    }
    const notification = await Notification.findOneAndUpdate(
      { _id: req.params.id, user: req.user._id },
      { $set: { read: true } },
      { returnDocument: 'after' }
    );
    if (!notification) {
      return res.status(404).json({ success: false, error: 'Notification not found' });
    }
    res.json({ success: true, notification });
  } catch (err) {
    next(err);
  }
});

module.exports = router;


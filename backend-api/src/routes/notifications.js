const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const Notification = require('../models/Notification');
const ProcessingRun = require('../models/ProcessingRun');
const { broadcastEvent } = require('../services/eventBus');

router.get('/', auth, async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const { category, unreadOnly } = req.query;

    const filter = { user: req.user._id };
    if (category && category !== 'ALL') {
      filter.category = category;
    }
    if (unreadOnly === 'true') {
      filter.read = false;
    }

    const [notifications, total, unreadCount] = await Promise.all([
      Notification.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Notification.countDocuments(filter),
      Notification.countDocuments({ user: req.user._id, read: false })
    ]);

    const totalPages = Math.max(1, Math.ceil(total / limit));

    res.json({
      success: true,
      notifications,
      total,
      unreadCount,
      page,
      limit,
      totalPages
    });
  } catch (err) {
    next(err);
  }
});

router.get('/unread-count', auth, async (req, res, next) => {
  try {
    const unreadCount = await Notification.countDocuments({
      user: req.user._id,
      read: false
    });
    res.json({ success: true, unreadCount });
  } catch (err) {
    next(err);
  }
});

router.get('/sync-state', auth, async (req, res, next) => {
  try {
    const fifteenMinutesAgo = new Date(Date.now() - 15 * 60 * 1000);
    const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);

    await ProcessingRun.updateMany(
      {
        user: req.user._id,
        status: { $in: ['QUEUED', 'PROCESSING'] },
        updatedAt: { $lt: fifteenMinutesAgo }
      },
      {
        $set: {
          status: 'FAILED',
          errorDetail: 'Run timed out or was interrupted.',
          completedAt: new Date()
        }
      }
    );

    const [unreadCount, activeRuns, recentCompletedRuns, latestNotifications] = await Promise.all([
      Notification.countDocuments({ user: req.user._id, read: false }),
      ProcessingRun.find({
        user: req.user._id,
        status: { $in: ['QUEUED', 'PROCESSING'] },
        updatedAt: { $gte: fifteenMinutesAgo }
      })
        .sort({ updatedAt: -1 })
        .limit(5)
        .lean(),
      ProcessingRun.find({
        user: req.user._id,
        status: { $in: ['COMPLETED', 'FAILED'] },
        updatedAt: { $gte: fiveMinutesAgo }
      })
        .sort({ updatedAt: -1 })
        .limit(5)
        .lean(),
      Notification.find({ user: req.user._id })
        .sort({ createdAt: -1 })
        .limit(20)
        .lean()
    ]);

    res.json({
      success: true,
      unreadCount,
      activeRuns,
      recentCompletedRuns,
      latestNotifications,
      serverTime: Date.now()
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/read', auth, async (req, res, next) => {
  try {
    const notification = await Notification.findOneAndUpdate(
      { _id: req.params.id, user: req.user._id },
      { $set: { read: true } },
      { returnDocument: 'after' }
    );

    if (!notification) {
      return res.status(404).json({ success: false, error: 'Notification not found' });
    }

    const unreadCount = await Notification.countDocuments({
      user: req.user._id,
      read: false
    });

    broadcastEvent(req.user._id, 'NOTIFICATION_UPDATED', { notification, unreadCount });
    broadcastEvent(req.user._id, 'UNREAD_COUNT_CHANGED', { unreadCount });

    res.json({ success: true, notification, unreadCount });
  } catch (err) {
    next(err);
  }
});

router.patch('/read-all', auth, async (req, res, next) => {
  try {
    const result = await Notification.updateMany(
      { user: req.user._id, read: false },
      { $set: { read: true } }
    );

    broadcastEvent(req.user._id, 'NOTIFICATIONS_READ_ALL', { unreadCount: 0 });
    broadcastEvent(req.user._id, 'UNREAD_COUNT_CHANGED', { unreadCount: 0 });

    res.json({
      success: true,
      modifiedCount: result.modifiedCount,
      unreadCount: 0
    });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', auth, async (req, res, next) => {
  try {
    const notification = await Notification.findOneAndDelete({
      _id: req.params.id,
      user: req.user._id
    });

    if (!notification) {
      return res.status(404).json({ success: false, error: 'Notification not found' });
    }

    const unreadCount = await Notification.countDocuments({
      user: req.user._id,
      read: false
    });

    broadcastEvent(req.user._id, 'NOTIFICATION_DELETED', {
      notificationId: req.params.id,
      unreadCount
    });
    broadcastEvent(req.user._id, 'UNREAD_COUNT_CHANGED', { unreadCount });

    res.json({ success: true, message: 'Notification deleted', unreadCount });
  } catch (err) {
    next(err);
  }
});

router.delete('/clear-read', auth, async (req, res, next) => {
  try {
    const result = await Notification.deleteMany({
      user: req.user._id,
      read: true
    });

    res.json({
      success: true,
      deletedCount: result.deletedCount
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

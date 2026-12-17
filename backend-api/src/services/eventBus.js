const crypto = require('crypto');
const Notification = require('../models/Notification');
const socketService = require('./socketService');
const { connection } = require('../config/redis');
const { getNotificationCounts } = require('./notificationQuery');

const INSTANCE_ID = `${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
let redisPublisher = null;
let redisSubscriber = null;

try {
  if (connection && typeof connection.duplicate === 'function') {
    redisPublisher = connection.duplicate();
    redisSubscriber = connection.duplicate();

    redisPublisher.on('error', () => {});
    redisSubscriber.on('error', () => {});

    redisSubscriber.subscribe('careerlens:realtime_events', (err) => {
      if (err) console.error('Redis subscriber error:', err.message);
    });

    redisSubscriber.on('message', (channel, message) => {
      if (channel === 'careerlens:realtime_events') {
        try {
          const parsed = JSON.parse(message);
          if (parsed.originId === INSTANCE_ID) return;
          if (parsed.userId) {
            socketService.emitToUser(parsed.userId, parsed.event, parsed.payload);
          } else {
            socketService.emitBroadcast(parsed.event, parsed.payload);
          }
        } catch (e) {
          console.error('Error handling Redis realtime event:', e.message);
        }
      }
    });
  }
} catch (e) {
  console.warn('Redis pub/sub setup bypassed:', e.message);
}

function broadcastEvent(userId, event, payload) {
  if (userId) {
    socketService.emitToUser(userId, event, payload);
  } else {
    socketService.emitBroadcast(event, payload);
  }

  if (redisPublisher && redisPublisher.status === 'ready') {
    try {
      redisPublisher.publish('careerlens:realtime_events', JSON.stringify({ originId: INSTANCE_ID, userId, event, payload })).catch(() => {});
    } catch {}
  }
}

async function notifyUser(userId, {
  type = 'SYSTEM',
  category = 'SYSTEM',
  title,
  message = '',
  actionUrl = '',
  metadata = {},
  dedupKey = null
}) {
  try {
    let notification;
    if (dedupKey) {
      notification = await Notification.findOneAndUpdate(
        { user: userId, dedupKey },
        {
          $set: {
            type,
            category,
            title,
            message,
            actionUrl,
            metadata,
            read: false,
            updatedAt: new Date()
          },
          $setOnInsert: {
            user: userId,
            dedupKey,
            createdAt: new Date()
          }
        },
        { upsert: true, returnDocument: 'after' }
      );
    } else {
      notification = await Notification.create({
        user: userId,
        type,
        category,
        title,
        message,
        actionUrl,
        metadata
      });
    }

    const counts = await getNotificationCounts(userId);
    const unreadCount = counts.unread;

    broadcastEvent(userId, 'NOTIFICATION_CREATED', { notification, unreadCount, counts });
    broadcastEvent(userId, 'UNREAD_COUNT_CHANGED', { unreadCount, counts });

    return notification;
  } catch (err) {
    console.error('Failed to create notification:', err.message);
    return null;
  }
}

function emitRunProgress({
  userId,
  runId,
  jobId,
  taskType,
  progress = 0,
  stage = 'PROCESSING',
  message = '',
  targetEntity = null
}) {
  broadcastEvent(userId, 'PROCESSING_PROGRESS', {
    runId,
    jobId,
    taskType,
    progress,
    stage,
    message,
    targetEntity
  });
}

function emitRunCompleted({
  userId,
  runId,
  jobId,
  taskType,
  resultPayload = null,
  targetEntity = null
}) {
  broadcastEvent(userId, 'PROCESSING_COMPLETED', {
    runId,
    jobId,
    taskType,
    resultPayload,
    targetEntity
  });
}

function emitRunFailed({
  userId,
  runId,
  jobId,
  taskType,
  errorDetail = '',
  targetEntity = null
}) {
  broadcastEvent(userId, 'PROCESSING_FAILED', {
    runId,
    jobId,
    taskType,
    errorDetail,
    targetEntity
  });
}

function emitOpportunityUpdated(userId, payload) {
  broadcastEvent(userId, 'OPPORTUNITY_UPDATED', payload);
  if (payload.opportunityId) {
    socketService.emitToOpportunity(payload.opportunityId, 'OPPORTUNITY_UPDATED', payload);
  }
}

function emitEvidenceUpdated(userId, payload) {
  broadcastEvent(userId, 'EVIDENCE_UPDATED', payload);
}

function emitReadinessUpdated(userId, payload) {
  broadcastEvent(userId, 'READINESS_UPDATED', payload);
}

function emitAssessmentCompleted(userId, payload) {
  broadcastEvent(userId, 'ASSESSMENT_COMPLETED', payload);
}

function emitInterviewCompleted(userId, payload) {
  broadcastEvent(userId, 'INTERVIEW_COMPLETED', payload);
}

module.exports = {
  broadcastEvent,
  notifyUser,
  emitRunProgress,
  emitRunCompleted,
  emitRunFailed,
  emitOpportunityUpdated,
  emitEvidenceUpdated,
  emitReadinessUpdated,
  emitAssessmentCompleted,
  emitInterviewCompleted
};

const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  type: {
    type: String,
    enum: [
      'PROCESSING_COMPLETE',
      'PROCESSING_FAILED',
      'MATCH_FOUND',
      'READINESS_UPDATE',
      'EVIDENCE_UPDATE',
      'APPLICATION_UPDATE',
      'SYSTEM'
    ],
    required: true
  },
  title: {
    type: String,
    required: true
  },
  message: {
    type: String,
    default: ''
  },
  read: {
    type: Boolean,
    default: false,
    index: true
  },
  actionUrl: {
    type: String,
    default: ''
  },
  category: {
    type: String,
    enum: ['PROCESSING', 'MATCH', 'READINESS', 'EVIDENCE', 'APPLICATION', 'SYSTEM'],
    default: 'SYSTEM'
  },
  metadata: {
    type: mongoose.Schema.Types.Mixed,
    default: {}
  },
  dedupKey: {
    type: String,
    index: true,
    sparse: true
  }
}, { timestamps: true });

notificationSchema.index({ user: 1, createdAt: -1 });
notificationSchema.index({ user: 1, read: 1 });

module.exports = mongoose.model('Notification', notificationSchema);

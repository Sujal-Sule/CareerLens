const mongoose = require('mongoose');

const emailIngestionRecordSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  channel: {
    type: String,
    enum: ['FORWARDED', 'WEBMAIL_CAPTURE', 'GMAIL_SYNC', 'OUTLOOK_SYNC'],
    required: true
  },
  sender: {
    type: String,
    default: ''
  },
  subject: {
    type: String,
    default: ''
  },
  messageId: {
    type: String,
    default: ''
  },
  contentHash: {
    type: String,
    default: ''
  },
  receivedAt: {
    type: Date,
    default: Date.now
  },
  status: {
    type: String,
    enum: ['QUEUED', 'INGESTED', 'DUPLICATE_SKIPPED', 'UNRELATED_SKIPPED', 'FAILED_ATTACHMENT', 'FAILED'],
    default: 'QUEUED'
  },
  opportunity: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Opportunity',
    default: null
  },
  attachmentSummary: [{
    fileName: String,
    mimeType: String,
    size: Number,
    status: {
      type: String,
      enum: ['PARSED', 'UNSUPPORTED', 'FAILED']
    },
    error: String
  }],
  reason: {
    type: String,
    default: ''
  },
  rawPreview: {
    type: String,
    default: ''
  }
}, { timestamps: true });

emailIngestionRecordSchema.index({ user: 1, createdAt: -1 });
emailIngestionRecordSchema.index({ user: 1, messageId: 1 });
emailIngestionRecordSchema.index({ user: 1, contentHash: 1 });

module.exports = mongoose.model('EmailIngestionRecord', emailIngestionRecordSchema);

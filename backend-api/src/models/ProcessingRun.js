const mongoose = require('mongoose');

const processingRunSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  jobId: {
    type: String, // BullMQ Job ID
    required: true
  },
  taskType: {
    type: String,
    enum: ['RESUME_EXTRACTION', 'JD_ANALYSIS', 'JD_EXTRACTION', 'GITHUB_SYNC', 'MATCH_RECALCULATION', 'READINESS_UPDATE'],
    required: true
  },
  status: {
    type: String,
    enum: ['QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED'],
    default: 'QUEUED'
  },
  targetEntity: {
    entityModel: String, // e.g., 'SourceDocument', 'Opportunity'
    entityId: mongoose.Schema.Types.ObjectId
  },
  progress: {
    type: Number,
    min: 0,
    max: 100,
    default: 0
  },
  resultPayload: {
    type: mongoose.Schema.Types.Mixed // Normalized analysis payload output by FastAPI
  },
  errorDetail: {
    type: String // User-visible errors
  },
  attempts: {
    type: Number,
    default: 0
  },
  modelEngine: {
    type: String
  },
  completedAt: {
    type: Date
  }
}, { timestamps: true });

processingRunSchema.index({ user: 1, createdAt: -1 });
processingRunSchema.index({ user: 1, 'targetEntity.entityId': 1, createdAt: -1 });

module.exports = mongoose.model('ProcessingRun', processingRunSchema);

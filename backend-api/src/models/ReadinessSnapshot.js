const mongoose = require('mongoose');

const readinessSnapshotSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  targetType: {
    type: String,
    enum: ['ROLE_PROFILE', 'OPPORTUNITY'],
    required: true
  },
  targetKey: {
    type: String,
    required: true
  },
  targetLabel: {
    type: String,
    required: true
  },
  overallReadinessScore: {
    type: Number,
    min: 0,
    max: 100,
    required: true
  },
  coverageScore: { type: Number, default: 0 },
  evidenceStrengthScore: { type: Number, default: 0 },
  freshnessScore: { type: Number, default: 0 },
  uncertaintyScore: { type: Number, default: 0 },
  metRequirementsCount: { type: Number, default: 0 },
  totalRequirementsCount: { type: Number, default: 0 },
  completedRoadmapSteps: { type: Number, default: 0 },
  totalRoadmapSteps: { type: Number, default: 0 },
  triggerReason: {
    type: String,
    enum: ['INITIAL', 'MANUAL', 'ROLE_CHANGE', 'EVIDENCE_UPDATE', 'ROADMAP_PROGRESS', 'OPPORTUNITY_ANALYSIS'],
    default: 'MANUAL'
  },
  recordedAt: {
    type: Date,
    default: Date.now
  }
}, { timestamps: true });

readinessSnapshotSchema.index({ user: 1, recordedAt: -1 });

module.exports = mongoose.model('ReadinessSnapshot', readinessSnapshotSchema);


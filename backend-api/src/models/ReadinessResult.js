const mongoose = require('mongoose');

const requirementBreakdownSchema = new mongoose.Schema({
  skillName: { type: String, required: true },
  category: { type: String, default: 'Technical' },
  importance: {
    type: String,
    enum: ['MUST_HAVE', 'IMPORTANT', 'NICE_TO_HAVE'],
    default: 'IMPORTANT'
  },
  weight: { type: Number, default: 2 },
  prerequisites: { type: [String], default: [] },
  blockingPrerequisites: { type: [String], default: [] },
  studentHasSkill: { type: Boolean, default: false },
  matchedSkillName: { type: String, default: '' },
  matchType: {
    type: String,
    enum: ['EXACT', 'SEMANTIC', 'NONE'],
    default: 'NONE'
  },
  status: {
    type: String,
    enum: ['STRONG', 'WEAK', 'MISSING', 'CONFLICTED'],
    default: 'MISSING'
  },
  evidenceLevel: {
    type: String,
    enum: ['NONE', 'CLAIMED', 'OBSERVED', 'DEMONSTRATED'],
    default: 'NONE'
  },
  confidenceScore: { type: Number, default: 0 },
  evidenceCount: { type: Number, default: 0 },
  recencyDays: { type: Number, default: null },
  isOutdated: { type: Boolean, default: false },
  gapPriorityScore: { type: Number, default: 0 },
  note: { type: String, default: '' }
}, { _id: false });

const roadmapStepSchema = new mongoose.Schema({
  stepKey: { type: String, required: true },
  stepOrder: { type: Number, required: true },
  title: { type: String, required: true },
  description: { type: String, default: '' },
  skillName: { type: String, default: '' },
  priority: {
    type: String,
    enum: ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'],
    default: 'MEDIUM'
  },
  reason: { type: String, default: '' },
  actionType: {
    type: String,
    enum: ['LEARN_FOUNDATION', 'BUILD_PROJECT', 'VERIFY_EVIDENCE', 'REFRESH_STALE', 'RESOLVE_CONFLICT'],
    default: 'LEARN_FOUNDATION'
  },
  prerequisites: { type: [String], default: [] },
  prerequisitesMet: { type: Boolean, default: true },
  projectIdea: { type: String, default: '' },
  suggestedResources: { type: [String], default: [] },
  estimatedHours: { type: Number, default: 6 },
  status: {
    type: String,
    enum: ['TODO', 'IN_PROGRESS', 'COMPLETED'],
    default: 'TODO'
  },
  completed: { type: Boolean, default: false },
  completedAt: Date,
  notes: { type: String, default: '' }
}, { _id: false });

const readinessResultSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    unique: true
  },
  activeTargetType: {
    type: String,
    enum: ['ROLE_PROFILE', 'OPPORTUNITY'],
    default: 'ROLE_PROFILE'
  },
  activeTargetKey: {
    type: String,
    default: 'full-stack-developer'
  },
  activeTargetLabel: {
    type: String,
    default: 'Full-Stack Developer'
  },
  overallReadinessScore: {
    type: Number,
    min: 0,
    max: 100,
    default: 0
  },
  dimensions: {
    coverageScore: { type: Number, min: 0, max: 100, default: 0 },
    evidenceStrengthScore: { type: Number, min: 0, max: 100, default: 0 },
    freshnessScore: { type: Number, min: 0, max: 100, default: 0 },
    uncertaintyScore: { type: Number, min: 0, max: 100, default: 100 },
    certaintyLabel: {
      type: String,
      enum: ['HIGH', 'MODERATE', 'LOW'],
      default: 'LOW'
    }
  },
  jobMatchScoreComparison: {
    type: Number,
    default: null
  },
  categoryScores: {
    technical: { type: Number, default: 0 },
    behavioral: { type: Number, default: 0 },
    resumeStrength: { type: Number, default: 0 }
  },
  explanation: {
    type: String,
    default: ''
  },
  requirementsBreakdown: {
    type: [requirementBreakdownSchema],
    default: []
  },
  roadmap: {
    type: [roadmapStepSchema],
    default: []
  },
  sourceSignature: {
    type: String,
    default: ''
  },
  lastRecalculatedAt: {
    type: Date,
    default: Date.now
  }
}, { timestamps: true });

module.exports = mongoose.model('ReadinessResult', readinessResultSchema);

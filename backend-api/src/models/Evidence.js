const mongoose = require('mongoose');

const evidenceSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  skill: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Skill',
    required: true
  },
  sourceType: {
    type: String,
    enum: ['RESUME', 'MANUAL', 'PROJECT', 'GITHUB', 'ASSESSMENT', 'INTERVIEW'],
    required: true
  },
  evidenceKind: {
    type: String,
    enum: ['CLAIMED', 'OBSERVED', 'DEMONSTRATED'],
    default: 'CLAIMED'
  },
  adapter: {
    type: String,
    enum: ['resume', 'manual', 'project', 'github', 'assessment', 'interview'],
    default: 'manual'
  },
  sourceReference: {
    type: String,
    default: 'manual-entry'
  },
  sourceModel: {
    type: String,
    enum: ['SourceDocument', 'Project', 'StudentProfile', 'ManualInput', 'External'],
    default: 'ManualInput'
  },
  fingerprint: {
    type: String,
    required: true
  },
  title: {
    type: String
  },
  description: {
    type: String
  },
  strength: {
    type: Number,
    min: 0,
    max: 1,
    default: 0.45
  },
  confidence: {
    type: Number,
    min: 0,
    max: 1,
    default: 0.5
  },
  activityDate: {
    type: Date,
    default: Date.now
  },
  verificationMethod: {
    type: String,
    enum: ['NONE', 'SELF_ATTESTED', 'DOCUMENT_PARSE', 'PROJECT_ARTIFACT', 'USER_VERIFIED', 'GITHUB_ACTIVITY', 'ASSESSMENT_RUBRIC', 'INTERVIEW_EVAL'],
    default: 'NONE'
  },
  verified: {
    type: Boolean,
    default: false
  },
  status: {
    type: String,
    enum: ['ACTIVE', 'OUTDATED', 'CONFLICTED', 'ARCHIVED'],
    default: 'ACTIVE'
  },
  contradictionNote: {
    type: String
  },
  metadata: {
    type: mongoose.Schema.Types.Mixed
  }
}, { timestamps: true });

evidenceSchema.index({ user: 1, skill: 1, fingerprint: 1 }, { unique: true });
evidenceSchema.index({ user: 1, sourceType: 1, sourceReference: 1 });

module.exports = mongoose.model('Evidence', evidenceSchema);

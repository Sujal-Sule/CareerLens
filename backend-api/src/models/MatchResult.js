const mongoose = require('mongoose');

const matchResultSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  opportunity: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Opportunity',
    required: true
  },
  overallScore: {
    type: Number,
    min: 0,
    max: 100,
    required: true
  },
  canScore: {
    type: Boolean,
    default: true
  },
  analysisState: {
    type: String,
    enum: ['READY', 'EMPTY_PROFILE', 'SPARSE_EVIDENCE', 'INCOMPLETE_JD', 'FAILED_JD'],
    default: 'READY'
  },
  sparseEvidenceWarning: {
    type: Boolean,
    default: false
  },
  scoreDisclaimer: {
    type: String
  },
  exactMatches: [{
    requiredSkill: String,
    matchedSkill: String,
    matchedCanonical: String,
    matchedEvidenceLevel: String,
    matchedConfidenceScore: Number,
    importance: String,
    supportingText: String,
    rawScore: Number,
    score: Number,
    confidence: Number,
    explanation: String
  }],
  semanticMatches: [{
    requiredSkill: String,
    matchedSkill: String,
    matchedCanonical: String,
    matchedEvidenceLevel: String,
    matchedConfidenceScore: Number,
    importance: String,
    supportingText: String,
    relationType: String,
    rawScore: Number,
    score: Number,
    confidence: Number,
    isUncertain: Boolean,
    explanation: String,
    userOverride: {
      type: String,
      enum: ['NONE', 'CONFIRMED', 'REJECTED'],
      default: 'NONE'
    }
  }],
  missingGaps: [{
    requiredSkill: String,
    importance: String,
    supportingText: String,
    category: String,
    gapType: String,
    unknownVsConfirmed: String,
    explanation: String
  }],
  weakAreas: [{
    requiredSkill: String,
    matchedCanonical: String,
    importance: String,
    matchType: String,
    matchedEvidenceLevel: String,
    matchedConfidenceScore: Number,
    gapType: String,
    score: Number,
    explanation: String,
    suggestedAction: String,
    supportingText: String
  }],
  requirementResults: [{
    requiredSkill: String,
    category: String,
    importance: String,
    outcome: String,
    matchType: String,
    matchedCanonical: String,
    matchedEvidenceLevel: String,
    matchedConfidenceScore: Number,
    rawScore: Number,
    effectiveScore: Number,
    gapType: String,
    unknownVsConfirmed: String,
    isUncertain: Boolean,
    supportingText: String,
    explanation: String,
    suggestedAction: String
  }],
  prioritizedGaps: [{
    rank: Number,
    requiredSkill: String,
    importance: String,
    category: String,
    outcome: String,
    gapType: String,
    unknownVsConfirmed: String,
    severity: Number,
    explanation: String,
    suggestedAction: String
  }],
  semanticOverrides: {
    type: Map,
    of: String,
    default: {}
  },
  strengths: [{
    requirement: String,
    matchedSkill: String,
    requiredSkill: String,
    matchedCanonical: String,
    importance: String,
    matchedEvidenceLevel: String,
    matchedConfidenceScore: Number,
    evidenceReference: String,
    explanation: String,
    supportingText: String
  }],
  gaps: [{
    requirement: String,
    importance: String,
    missingSkill: String,
    suggestedAction: String
  }],
  aiSummary: {
    type: String
  },
  profileVersion: {
    type: String
  },
  jobVersion: {
    type: String
  },
  engineVersion: {
    type: String,
    default: 'part8-v1'
  },
  computedAt: {
    type: Date
  },
  isStale: {
    type: Boolean,
    default: false
  },
  processingRun: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'ProcessingRun'
  }
}, { timestamps: true });

// Ensure one match result per user per opportunity
matchResultSchema.index({ user: 1, opportunity: 1 }, { unique: true });

module.exports = mongoose.model('MatchResult', matchResultSchema);

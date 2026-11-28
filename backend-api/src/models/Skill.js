const mongoose = require('mongoose');

const skillSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  name: {
    type: String,
    required: true,
    trim: true
  },
  category: {
    type: String
  },
  confidenceScore: {
    type: Number,
    min: 0,
    max: 100,
    default: 0
  },
  evidenceLevel: {
    type: String,
    enum: ['NONE', 'CLAIMED', 'OBSERVED', 'DEMONSTRATED'],
    default: 'NONE'
  },
  evidenceSummary: {
    totalCount: { type: Number, default: 0 },
    claimCount: { type: Number, default: 0 },
    observedCount: { type: Number, default: 0 },
    demonstratedCount: { type: Number, default: 0 },
    outdatedCount: { type: Number, default: 0 },
    conflictedCount: { type: Number, default: 0 }
  },
  latestActivityAt: {
    type: Date
  },
  highestVerificationMethod: {
    type: String,
    default: 'NONE'
  },
  hasContradiction: {
    type: Boolean,
    default: false
  },
  contradictionNote: {
    type: String
  }
}, { timestamps: true });

skillSchema.index({ user: 1, name: 1 }, { unique: true });

module.exports = mongoose.model('Skill', skillSchema);

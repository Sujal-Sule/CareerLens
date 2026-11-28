const mongoose = require('mongoose');

const interviewTurnSchema = new mongoose.Schema({
  turnIndex: { type: Number, required: true },
  turnType: {
    type: String,
    enum: ['PROJECT_DEEP_DIVE', 'FOLLOW_UP', 'GAP_PROBE', 'ROLE_SCENARIO', 'BEHAVIORAL_STAR'],
    default: 'ROLE_SCENARIO'
  },
  focusSkill: { type: String, default: '' },
  projectTitle: { type: String, default: '' },
  prompt: { type: String, required: true },
  criteriaFocus: [{ type: String }],
  userAnswer: { type: String, default: '' },
  answeredAt: { type: Date, default: null },
  evaluation: {
    evaluationScore: { type: Number, default: null },
    criteriaScores: {
      technicalDepth: { type: Number, default: 0 },
      evidenceGrounding: { type: Number, default: 0 },
      tradeoffsAndEdgeCases: { type: Number, default: 0 },
      clarityAndStructure: { type: Number, default: 0 }
    },
    strengths: [{ type: String }],
    improvementAreas: [{ type: String }],
    actionableFeedback: { type: String, default: '' },
    detectedTopics: [{ type: String }],
    practiceCaveat: { type: String, default: '' }
  }
}, { _id: false });

const interviewSessionSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  title: {
    type: String,
    required: true,
    trim: true
  },
  targetType: {
    type: String,
    enum: ['OPPORTUNITY', 'ROLE', 'GENERAL'],
    default: 'GENERAL'
  },
  targetKey: {
    type: String,
    default: ''
  },
  targetRole: {
    type: String,
    default: 'Full-Stack Developer'
  },
  jobTitle: {
    type: String,
    default: ''
  },
  company: {
    type: String,
    default: ''
  },
  contextSnapshot: {
    projectsUsed: [{ type: String }],
    gapsTargeted: [{ type: String }],
    strongSkillsUsed: [{ type: String }]
  },
  status: {
    type: String,
    enum: ['IN_PROGRESS', 'COMPLETED', 'ABANDONED'],
    default: 'IN_PROGRESS'
  },
  maxTurns: {
    type: Number,
    default: 5,
    min: 2,
    max: 10
  },
  mode: {
    type: String,
    enum: ['TEXT', 'VOICE'],
    default: 'TEXT'
  },
  voiceName: {
    type: String,
    default: 'Aoede'
  },
  languageMode: {
    type: String,
    enum: ['MULTILINGUAL', 'ENGLISH', 'HINDI'],
    default: 'MULTILINGUAL'
  },
  liveModel: {
    type: String,
    default: 'models/gemini-3.8-live'
  },
  turns: [interviewTurnSchema],
  overallScore: {
    type: Number,
    min: 0,
    max: 100,
    default: 0
  },
  skillBreakdown: [{
    skillName: String,
    turnsCount: Number,
    averageScore: Number,
    strengths: [String],
    improvementAreas: [String]
  }],
  recommendedPreparation: [{ type: String }],
  evidenceWritten: {
    type: Boolean,
    default: false
  },
  startedAt: {
    type: Date,
    default: Date.now
  },
  completedAt: {
    type: Date,
    default: null
  }
}, { timestamps: true });

interviewSessionSchema.index({ user: 1, createdAt: -1 });
interviewSessionSchema.index({ user: 1, status: 1 });

module.exports = mongoose.model('InterviewSession', interviewSessionSchema);

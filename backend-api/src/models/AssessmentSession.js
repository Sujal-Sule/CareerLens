const mongoose = require('mongoose');

const questionAttemptSchema = new mongoose.Schema({
  questionId: { type: String, required: true },
  skill: { type: String, required: true },
  difficulty: {
    type: String,
    enum: ['EASY', 'MEDIUM', 'HARD'],
    default: 'MEDIUM'
  },
  taskType: {
    type: String,
    enum: ['MCQ', 'CODE_TRACE', 'SHORT_EXPLANATION'],
    default: 'MCQ'
  },
  prompt: { type: String, required: true },
  codeSnippet: { type: String, default: '' },
  options: [{ type: String }],
  correctIndex: { type: Number },
  expectedKeywords: { type: [[String]], default: [] },
  minWords: { type: Number, default: 12 },
  rubricSummary: { type: String, default: '' },
  explanation: { type: String, default: '' },
  userAnswer: { type: String, default: '' },
  selectedOptionIndex: { type: Number, default: null },
  answeredAt: { type: Date, default: null },
  evaluation: {
    scoreRatio: { type: Number, default: null },
    isCorrect: { type: Boolean, default: null },
    earnedPoints: { type: Number, default: 0 },
    maxPoints: { type: Number, default: 10 },
    feedback: { type: String, default: '' },
    strengthsMatched: [{ type: String }],
    missingConcepts: [{ type: String }],
    evaluationUncertainty: { type: Number, default: 0.05 },
    uncertaintyNote: { type: String, default: '' }
  }
}, { _id: false });

const assessmentSessionSchema = new mongoose.Schema({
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
    enum: ['OPPORTUNITY', 'ROLE', 'SKILLS'],
    default: 'SKILLS'
  },
  targetKey: {
    type: String,
    default: ''
  },
  targetSkills: [{
    skillName: { type: String, required: true },
    reason: { type: String, default: 'WEAK_OR_UNVERIFIED' },
    priorConfidence: { type: Number, default: 0.5 }
  }],
  status: {
    type: String,
    enum: ['IN_PROGRESS', 'COMPLETED', 'ABANDONED'],
    default: 'IN_PROGRESS'
  },
  maxQuestions: {
    type: Number,
    default: 6,
    min: 2,
    max: 15
  },
  currentDifficulty: {
    type: String,
    enum: ['EASY', 'MEDIUM', 'HARD'],
    default: 'MEDIUM'
  },
  questions: [questionAttemptSchema],
  overallScore: {
    type: Number,
    min: 0,
    max: 100,
    default: 0
  },
  skillBreakdown: [{
    skillName: String,
    questionsCount: Number,
    averageScoreRatio: Number,
    avgUncertainty: Number,
    demonstratedStrengths: [String],
    weakAreas: [String]
  }],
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

assessmentSessionSchema.index({ user: 1, createdAt: -1 });
assessmentSessionSchema.index({ user: 1, status: 1 });

module.exports = mongoose.model('AssessmentSession', assessmentSessionSchema);

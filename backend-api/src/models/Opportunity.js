const mongoose = require('mongoose');

const opportunitySchema = new mongoose.Schema({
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
  company: {
    type: String,
    required: true,
    trim: true
  },
  location: {
    type: String,
    default: 'Remote / Unspecified'
  },
  deadline: {
    type: String
  },
  url: {
    type: String
  },
  sourceUrl: {
    type: String
  },
  description: {
    type: String
  },
  rawText: {
    type: String
  },
  skills: [{
    type: String
  }],
  normalizedSkills: [{
    raw: String,
    canonical: String,
    category: String,
    confidence: Number
  }],
  nontechnicalSkills: [{
    type: String
  }],
  responsibilities: [{
    type: String
  }],
  experienceRequirements: [{
    type: String
  }],
  educationRequirements: [{
    type: String
  }],
  requirements: [{
    skill: String,
    canonicalSkill: String,
    rawSkill: String,
    category: {
      type: String,
      enum: ['TECHNICAL_SKILL', 'NONTECHNICAL_SKILL', 'RESPONSIBILITY', 'EXPERIENCE', 'EDUCATION', 'OTHER'],
      default: 'TECHNICAL_SKILL'
    },
    importance: {
      type: String,
      enum: ['REQUIRED', 'NICE_TO_HAVE', 'PREFERRED'],
      default: 'REQUIRED'
    },
    supportingText: String,
    confidence: {
      type: Number,
      default: 0.85
    },
    isUncertain: {
      type: Boolean,
      default: false
    },
    userVerified: {
      type: Boolean,
      default: false
    }
  }],
  status: {
    type: String,
    enum: ['DISCOVERED', 'SAVED', 'ANALYZING', 'MATCHED', 'PREPARING', 'APPLIED', 'ASSESSMENT', 'INTERVIEW', 'INTERVIEWING', 'OFFER', 'REJECTED'],
    default: 'SAVED'
  },
  statusHistory: [{
    fromStatus: { type: String },
    toStatus: { type: String, required: true },
    changedAt: { type: Date, default: Date.now },
    note: { type: String, default: '' },
    source: {
      type: String,
      enum: ['MANUAL', 'CHROME_EXTENSION', 'SYSTEM', 'EMAIL'],
      default: 'MANUAL'
    },
    detectedMetadata: { type: mongoose.Schema.Types.Mixed }
  }],
  appliedAt: {
    type: Date
  },
  interviewDate: {
    type: Date
  },
  assessmentDate: {
    type: Date
  },
  salary: {
    type: String,
    default: ''
  },
  preparationNotes: {
    type: String,
    default: ''
  },
  preparationChecklist: [{
    label: { type: String, required: true },
    completed: { type: Boolean, default: false },
    completedAt: { type: Date }
  }],
  contacts: [{
    name: { type: String },
    role: { type: String },
    email: { type: String },
    notes: { type: String }
  }],
  employerAssessment: {
    platform: { type: String, default: '' },
    deadline: { type: Date },
    url: { type: String, default: '' },
    status: {
      type: String,
      enum: ['NOT_STARTED', 'IN_PROGRESS', 'SUBMITTED', 'PASSED', 'REJECTED'],
      default: 'NOT_STARTED'
    },
    notes: { type: String, default: '' }
  },
  processingStatus: {
    type: String,
    enum: ['PENDING', 'PROCESSING', 'COMPLETED', 'FAILED'],
    default: 'PENDING'
  },
  processingError: {
    type: String,
    default: ''
  },
  archived: {
    type: Boolean,
    default: false
  },
  notes: {
    type: String,
    default: ''
  },
  matchScore: {
    type: Number,
    min: 0,
    max: 100,
    default: 0
  },
  source: {
    type: String,
    enum: ['MANUAL_PASTE', 'FILE_IMPORT', 'HYBRID_IMPORT', 'CHROME_EXTENSION', 'EMAIL_INGESTION', 'JOB_DISCOVERY', 'MANUAL_ENTRY'],
    default: 'MANUAL_PASTE'
  },
  discoveryMeta: {
    provider: { type: String, default: '' },
    externalId: { type: String, default: '' },
    discoveredAt: { type: Date }
  },
  emailMetadata: {
    channel: {
      type: String,
      enum: ['FORWARDED', 'WEBMAIL_CAPTURE', 'GMAIL_SYNC', 'OUTLOOK_SYNC']
    },
    sender: { type: String, default: '' },
    subject: { type: String, default: '' },
    messageId: { type: String, default: '' },
    threadId: { type: String, default: '' },
    receivedAt: { type: Date },
    attachmentNames: [{ type: String }],
    contentHash: { type: String, default: '' }
  },
  sourceDocument: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'SourceDocument'
  }
}, { timestamps: true });

opportunitySchema.index({ user: 1, title: 1, company: 1 });
opportunitySchema.index({ user: 1, createdAt: -1 });
opportunitySchema.index({ user: 1, processingStatus: 1, status: 1 });
opportunitySchema.index({ user: 1, 'emailMetadata.messageId': 1 });
opportunitySchema.index({ user: 1, 'emailMetadata.contentHash': 1 });

module.exports = mongoose.model('Opportunity', opportunitySchema);

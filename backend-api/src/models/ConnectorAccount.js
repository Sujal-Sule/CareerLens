const mongoose = require('mongoose');

const connectorAccountSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  provider: {
    type: String,
    enum: ['GITHUB', 'GOOGLE', 'OUTLOOK'],
    required: true
  },
  providerAccountId: {
    type: String,
    required: true
  },
  username: String,
  emailAddress: String,
  displayName: String,
  profileUrl: String,
  avatarUrl: String,
  scopes: {
    type: [String],
    default: []
  },
  accessToken: {
    type: String,
    default: ''
  },
  refreshToken: String,
  tokenExpiry: Date,
  lastSyncedAt: Date,
  lastIncrementalSyncAt: Date,
  syncStatus: {
    type: String,
    enum: ['IDLE', 'SYNCING', 'COMPLETED', 'PARTIAL', 'FAILED'],
    default: 'IDLE'
  },
  lastSyncError: String,
  rateLimitRemaining: Number,
  rateLimitResetAt: Date,
  webhookSecret: String,
  webhookStatus: {
    type: String,
    enum: ['NOT_CONFIGURED', 'ACTIVE', 'MANUAL_ONLY', 'PARTIAL'],
    default: 'MANUAL_ONLY'
  },
  syncStats: {
    totalRepos: { type: Number, default: 0 },
    originalRepos: { type: Number, default: 0 },
    forkedRepos: { type: Number, default: 0 },
    syncedProjects: { type: Number, default: 0 },
    languagesCount: { type: Number, default: 0 },
    authoredCommitsTotal: { type: Number, default: 0 },
    pullRequestsTotal: { type: Number, default: 0 },
    issuesTotal: { type: Number, default: 0 },
    githubEvidenceCount: { type: Number, default: 0 },
    webhookReposCount: { type: Number, default: 0 },
    emailMessagesScanned: { type: Number, default: 0 },
    emailOpportunitiesCreated: { type: Number, default: 0 },
    emailDuplicatesSkipped: { type: Number, default: 0 },
    emailUnrelatedSkipped: { type: Number, default: 0 }
  },
  status: {
    type: String,
    enum: ['ACTIVE', 'EXPIRED', 'DISCONNECTED'],
    default: 'ACTIVE'
  }
}, { timestamps: true });

// A user can only have one active connection per provider
connectorAccountSchema.index({ user: 1, provider: 1 }, { unique: true });

module.exports = mongoose.model('ConnectorAccount', connectorAccountSchema);

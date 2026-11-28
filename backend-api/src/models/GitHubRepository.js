const mongoose = require('mongoose');

const githubRepositorySchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  connectorAccount: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'ConnectorAccount'
  },
  repoId: {
    type: String,
    required: true
  },
  fullName: {
    type: String,
    required: true
  },
  name: {
    type: String,
    required: true
  },
  owner: {
    type: String,
    required: true
  },
  htmlUrl: {
    type: String,
    required: true
  },
  description: {
    type: String,
    default: ''
  },
  homepage: {
    type: String,
    default: ''
  },
  isPrivate: {
    type: Boolean,
    default: false
  },
  isFork: {
    type: Boolean,
    default: false
  },
  isTemplate: {
    type: Boolean,
    default: false
  },
  defaultBranch: {
    type: String,
    default: 'main'
  },
  stargazersCount: {
    type: Number,
    default: 0
  },
  forksCount: {
    type: Number,
    default: 0
  },
  openIssuesCount: {
    type: Number,
    default: 0
  },
  sizeKb: {
    type: Number,
    default: 0
  },
  primaryLanguage: {
    type: String,
    default: ''
  },
  languages: {
    type: Map,
    of: Number,
    default: {}
  },
  topics: {
    type: [String],
    default: []
  },
  dependencies: {
    type: [String],
    default: []
  },
  manifestFiles: {
    type: [String],
    default: []
  },
  readmeExcerpt: {
    type: String,
    default: ''
  },
  authoredCommitCount: {
    type: Number,
    default: 0
  },
  lastAuthoredCommitAt: Date,
  pullRequestsCount: {
    type: Number,
    default: 0
  },
  mergedPullRequestsCount: {
    type: Number,
    default: 0
  },
  issuesCount: {
    type: Number,
    default: 0
  },
  contributionRole: {
    type: String,
    enum: [
      'AUTHORED_OWNER',
      'COLLABORATOR',
      'FORK_CONTRIBUTED',
      'FORK_NO_CONTRIBUTION',
      'TEMPLATE_OR_DEPENDENCY_ONLY'
    ],
    default: 'TEMPLATE_OR_DEPENDENCY_ONLY'
  },
  contributionSummary: {
    type: String,
    default: ''
  },
  webhookRegistered: {
    type: Boolean,
    default: false
  },
  webhookId: Number,
  etag: String,
  pushedAt: Date,
  repoCreatedAt: Date,
  repoUpdatedAt: Date,
  lastSyncedAt: {
    type: Date,
    default: Date.now
  },
  deepAnalysis: {
    treeEntriesCount: { type: Number, default: 0 },
    hasTests: { type: Boolean, default: false },
    testFilesCount: { type: Number, default: 0 },
    hasCiCd: { type: Boolean, default: false },
    ciFiles: { type: [String], default: [] },
    hasContainerization: { type: Boolean, default: false },
    architecturalPatterns: { type: [String], default: [] },
    recentCommits30d: { type: Number, default: 0 },
    activeWeeks: { type: Number, default: 0 },
    commitConsistency: {
      type: String,
      enum: ['HIGH', 'MODERATE', 'LOW'],
      default: 'LOW'
    },
    analyzedAt: { type: Date }
  }
}, { timestamps: true });

githubRepositorySchema.index({ user: 1, repoId: 1 }, { unique: true });

module.exports = mongoose.model('GitHubRepository', githubRepositorySchema);


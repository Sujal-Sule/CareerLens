const StudentProfile = require('../models/StudentProfile');
const Skill = require('../models/Skill');
const Evidence = require('../models/Evidence');
const Project = require('../models/Project');
const SourceDocument = require('../models/SourceDocument');
const Opportunity = require('../models/Opportunity');
const MatchResult = require('../models/MatchResult');
const ProcessingRun = require('../models/ProcessingRun');
const ReadinessResult = require('../models/ReadinessResult');
const Application = require('../models/Application');
const Notification = require('../models/Notification');
const ConnectorAccount = require('../models/ConnectorAccount');
const GitHubRepository = require('../models/GitHubRepository');
const { assessOpportunityAttention } = require('./opportunityQueryService');

function computeProfileCompleteness({ profile, skills, projects, resumeDocs }) {
  const safeProfile = profile || {};
  const completedResumes = (resumeDocs || []).filter(d => d.processingStatus === 'COMPLETED');
  const evidenceBackedCount = (skills || []).filter(
    s => s.evidenceLevel === 'OBSERVED' || s.evidenceLevel === 'DEMONSTRATED'
  ).length;
  const projectCount = Math.max(
    (projects || []).length,
    Array.isArray(safeProfile.projects) ? safeProfile.projects.length : 0
  );
  const expCount = (safeProfile.experience || []).length + (safeProfile.education || []).length;

  const checks = [
    {
      key: 'headline',
      label: 'Professional headline set',
      weight: 10,
      completed: Boolean(safeProfile.headline && safeProfile.headline.trim().length >= 3),
      actionPath: '/profile'
    },
    {
      key: 'targetRoles',
      label: 'Target roles specified',
      weight: 15,
      completed: Array.isArray(safeProfile.targetRoles) && safeProfile.targetRoles.length > 0,
      actionPath: '/profile'
    },
    {
      key: 'resume',
      label: 'Resume uploaded & processed',
      weight: 20,
      completed: completedResumes.length > 0,
      actionPath: '/profile'
    },
    {
      key: 'skills',
      label: 'At least 3 skills tracked',
      weight: 15,
      completed: (skills || []).length >= 3,
      actionPath: '/profile'
    },
    {
      key: 'evidenceBacked',
      label: 'Evidence-backed skills observed or demonstrated',
      weight: 20,
      completed: evidenceBackedCount > 0,
      actionPath: '/profile?tab=graph'
    },
    {
      key: 'projects',
      label: 'At least 1 project documented',
      weight: 10,
      completed: projectCount > 0,
      actionPath: '/profile'
    },
    {
      key: 'background',
      label: 'Experience or education added',
      weight: 10,
      completed: expCount > 0,
      actionPath: '/profile'
    }
  ];

  let score = 0;
  let completedCount = 0;
  for (const check of checks) {
    if (check.completed) {
      score += check.weight;
      completedCount += 1;
    }
  }

  let tier = 'EARLY';
  if (score >= 80) tier = 'READY';
  else if (score >= 45) tier = 'BUILDING';

  return {
    score,
    completedCount,
    totalChecks: checks.length,
    tier,
    checks,
    missingSteps: checks.filter(c => !c.completed),
    counts: {
      skillsTotal: (skills || []).length,
      evidenceBackedSkills: evidenceBackedCount,
      projectsCount: projectCount,
      targetRolesCount: (safeProfile.targetRoles || []).length,
      resumeCount: completedResumes.length
    }
  };
}

async function getDashboardSummary(userId) {
  const [
    profile,
    skills,
    projects,
    resumeDocs,
    opportunities,
    matches,
    recentRuns,
    readinessDoc,
    applications,
    notifications,
    unreadNotificationsCount,
    evidenceSourceCounts,
    githubAccount,
    githubRepoCount
  ] = await Promise.all([
    StudentProfile.findOne({ user: userId }),
    Skill.find({ user: userId }),
    Project.find({ user: userId }),
    SourceDocument.find({ user: userId, documentType: 'RESUME' }).sort({ createdAt: -1 }),
    Opportunity.find({ user: userId }).sort({ createdAt: -1 }),
    MatchResult.find({ user: userId }),
    ProcessingRun.find({ user: userId }).sort({ createdAt: -1 }).limit(15),
    ReadinessResult.findOne({ user: userId }),
    Application.find({ user: userId }),
    Notification.find({ user: userId }).sort({ createdAt: -1 }).limit(8),
    Notification.countDocuments({ user: userId, read: false }),
    Evidence.aggregate([
      { $match: { user: userId, status: { $ne: 'ARCHIVED' } } },
      { $group: { _id: '$sourceType', count: { $sum: 1 } } }
    ]),
    ConnectorAccount.findOne({ user: userId, provider: 'GITHUB' }),
    GitHubRepository.countDocuments({ user: userId })
  ]);

  const profileCompleteness = computeProfileCompleteness({ profile, skills, projects, resumeDocs });

  const matchByOppId = new Map(matches.map(m => [String(m.opportunity), m]));
  const latestRunByOppId = new Map();
  for (const run of recentRuns) {
    if (run.targetEntity?.entityModel === 'Opportunity' && run.targetEntity?.entityId) {
      const key = String(run.targetEntity.entityId);
      if (!latestRunByOppId.has(key)) latestRunByOppId.set(key, run);
    }
  }

  const activeOpps = opportunities.filter(o => !o.archived);
  const archivedCount = opportunities.length - activeOpps.length;

  const byStatus = {
    DISCOVERED: 0,
    SAVED: 0,
    PREPARING: 0,
    APPLIED: 0,
    ASSESSMENT: 0,
    INTERVIEW: 0,
    INTERVIEWING: 0,
    OFFER: 0,
    REJECTED: 0,
    ANALYZING: 0,
    MATCHED: 0
  };
  const byProcessingStatus = { PENDING: 0, PROCESSING: 0, COMPLETED: 0, FAILED: 0 };
  const bySource = {};
  const scoredItems = [];
  const needsAttention = [];
  let unscoreableCount = 0;
  let staleCount = 0;

  for (const opp of activeOpps) {
    byStatus[opp.status] = (byStatus[opp.status] || 0) + 1;
    byProcessingStatus[opp.processingStatus] = (byProcessingStatus[opp.processingStatus] || 0) + 1;
    bySource[opp.source] = (bySource[opp.source] || 0) + 1;

    const key = String(opp._id);
    const match = matchByOppId.get(key) || null;
    const latestRun = latestRunByOppId.get(key) || null;
    const attention = assessOpportunityAttention(opp, match, latestRun);

    if (attention.isStale) staleCount += 1;
    if (attention.needsAttention) {
      needsAttention.push({
        _id: opp._id,
        title: opp.title,
        company: opp.company,
        processingStatus: opp.processingStatus,
        processingError: opp.processingError || latestRun?.errorDetail || '',
        isFailed: attention.isFailed,
        isIncomplete: attention.isIncomplete,
        isStale: attention.isStale,
        reason: attention.reason,
        updatedAt: opp.updatedAt
      });
    }

    if (opp.processingStatus === 'COMPLETED' && match && match.canScore !== false) {
      scoredItems.push({
        _id: opp._id,
        title: opp.title,
        company: opp.company,
        status: opp.status,
        location: opp.location,
        matchScore: match.overallScore,
        analysisState: match.analysisState,
        sparseEvidenceWarning: Boolean(match.sparseEvidenceWarning),
        strengthCount: (match.strengths || []).length,
        gapCount: (match.prioritizedGaps || []).length,
        createdAt: opp.createdAt
      });
    } else if (opp.processingStatus === 'COMPLETED') {
      unscoreableCount += 1;
    }
  }

  scoredItems.sort((a, b) => b.matchScore - a.matchScore);
  const averageFitScore =
    scoredItems.length > 0
      ? Math.round(scoredItems.reduce((sum, item) => sum + item.matchScore, 0) / scoredItems.length)
      : null;
  const highestFitScore = scoredItems.length > 0 ? scoredItems[0].matchScore : null;

  const oppMap = new Map(opportunities.map(o => [String(o._id), o]));
  const docMap = new Map(resumeDocs.map(d => [String(d._id), d]));

  const failedResumes = resumeDocs
    .filter(d => d.processingStatus === 'FAILED')
    .slice(0, 3)
    .map(d => ({
      _id: d._id,
      fileName: d.fileName,
      errorDetail: d.errorDetail || 'Resume processing failed.',
      createdAt: d.createdAt
    }));

  const enrichedRuns = recentRuns.map(run => {
    const targetId = run.targetEntity?.entityId ? String(run.targetEntity.entityId) : null;
    let targetLabel = '';
    if (run.targetEntity?.entityModel === 'Opportunity' && targetId && oppMap.has(targetId)) {
      const targetOpp = oppMap.get(targetId);
      targetLabel = `${targetOpp.title}${targetOpp.company ? ` @ ${targetOpp.company}` : ''}`;
    } else if (run.targetEntity?.entityModel === 'SourceDocument' && targetId && docMap.has(targetId)) {
      targetLabel = docMap.get(targetId).fileName;
    }

    return {
      _id: run._id,
      taskType: run.taskType,
      status: run.status,
      errorDetail: run.errorDetail || '',
      attempts: run.attempts || 0,
      targetEntity: run.targetEntity || null,
      targetLabel,
      createdAt: run.createdAt,
      completedAt: run.completedAt || null
    };
  });

  const totalJobs = activeOpps.length;
  const completedJobs = byProcessingStatus.COMPLETED || 0;
  const inProgressJobs = (byProcessingStatus.PENDING || 0) + (byProcessingStatus.PROCESSING || 0);
  const failedJobs = byProcessingStatus.FAILED || 0;
  const completionRate = totalJobs > 0 ? Math.round((completedJobs / totalJobs) * 100) : 100;

  const evBySource = Object.fromEntries(evidenceSourceCounts.map(e => [e._id, e.count]));
  const appStatuses = applications.reduce((acc, app) => {
    acc[app.status] = (acc[app.status] || 0) + 1;
    return acc;
  }, {});

  return {
    profileCompleteness,
    opportunitySummary: {
      total: opportunities.length,
      activeTotal: activeOpps.length,
      archivedCount,
      byStatus,
      byProcessingStatus,
      bySource,
      scoreStats: {
        scoredCount: scoredItems.length,
        unscoreableCount,
        staleCount,
        averageFitScore,
        highestFitScore
      },
      topMatches: scoredItems.slice(0, 4),
      needsAttention: needsAttention.slice(0, 8)
    },
    analysisProgress: {
      totalJobs,
      completedJobs,
      inProgressJobs,
      failedJobs,
      completionRate,
      staleMatchesCount: staleCount,
      failedResumes,
      recentRuns: enrichedRuns
    },
    ecosystemSummary: {
      readiness: {
        implemented: Boolean(readinessDoc),
        score: readinessDoc ? readinessDoc.overallReadinessScore : null,
        activeTargetLabel: readinessDoc?.activeTargetLabel || null,
        dimensions: readinessDoc?.dimensions || null,
        categoryScores: readinessDoc ? readinessDoc.categoryScores : null,
        roadmapCount: readinessDoc?.roadmap?.length || 0,
        completedRoadmapCount: (readinessDoc?.roadmap || []).filter(r => r.completed).length,
        lastRecalculatedAt: readinessDoc?.lastRecalculatedAt || null
      },
      applications: {
        trackedCount: applications.length,
        activeFunnelCount: (byStatus.APPLIED || 0) + (byStatus.ASSESSMENT || 0) + (byStatus.INTERVIEW || 0) + (byStatus.INTERVIEWING || 0) + (byStatus.OFFER || 0),
        pipelineAppliedCount: (byStatus.APPLIED || 0) + (byStatus.ASSESSMENT || 0) + (byStatus.INTERVIEW || 0) + (byStatus.INTERVIEWING || 0) + (byStatus.OFFER || 0),
        byStage: byStatus,
        statuses: appStatuses
      },
      assessments: {
        evidenceCount: evBySource.ASSESSMENT || 0,
        interviewEvidenceCount: evBySource.INTERVIEW || 0,
        githubEvidenceCount: evBySource.GITHUB || 0
      },
      github: {
        connected: Boolean(githubAccount && githubAccount.status === 'ACTIVE'),
        status: githubAccount?.status || 'DISCONNECTED',
        username: githubAccount?.username || null,
        syncStatus: githubAccount?.syncStatus || 'IDLE',
        totalRepos: githubRepoCount || 0,
        syncedProjects: projects.filter(p => p.source === 'GITHUB_SYNC').length,
        lastSyncedAt: githubAccount?.lastSyncedAt || null
      },
      notifications: {
        unreadCount: unreadNotificationsCount,
        recent: notifications
      }
    }
  };
}

module.exports = {
  computeProfileCompleteness,
  getDashboardSummary
};


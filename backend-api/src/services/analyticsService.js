const Evidence = require('../models/Evidence');
const Opportunity = require('../models/Opportunity');
const MatchResult = require('../models/MatchResult');
const ReadinessResult = require('../models/ReadinessResult');
const ReadinessSnapshot = require('../models/ReadinessSnapshot');
const AssessmentSession = require('../models/AssessmentSession');
const InterviewSession = require('../models/InterviewSession');

async function getProgressAnalytics(userId) {
  const [
    evidences,
    opportunities,
    matches,
    readinessResults,
    snapshots,
    assessments,
    interviews
  ] = await Promise.all([
    Evidence.find({ user: userId, status: { $ne: 'ARCHIVED' } }).sort({ createdAt: 1 }).lean(),
    Opportunity.find({ user: userId, archived: { $ne: true } }).lean(),
    MatchResult.find({ user: userId }).lean(),
    ReadinessResult.find({ user: userId }).lean(),
    ReadinessSnapshot.find({ user: userId }).sort({ createdAt: 1 }).limit(30).lean(),
    AssessmentSession.find({ user: userId, status: 'COMPLETED' }).lean(),
    InterviewSession.find({ user: userId, status: 'COMPLETED' }).lean()
  ]);

  // 1. Evidence Growth by Source & Evidence Kind
  const evidenceBySource = {};
  const evidenceByKind = { CLAIMED: 0, OBSERVED: 0, DEMONSTRATED: 0 };
  const timelineMap = new Map();

  for (const ev of evidences) {
    const src = ev.sourceType || 'MANUAL';
    evidenceBySource[src] = (evidenceBySource[src] || 0) + 1;
    const kind = ev.evidenceKind || 'CLAIMED';
    evidenceByKind[kind] = (evidenceByKind[kind] || 0) + 1;

    const dayKey = new Date(ev.createdAt || Date.now()).toISOString().slice(0, 10);
    timelineMap.set(dayKey, (timelineMap.get(dayKey) || 0) + 1);
  }

  let runningTotal = 0;
  const evidenceGrowth = Array.from(timelineMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, added]) => {
      runningTotal += added;
      return { date, added, cumulativeTotal: runningTotal };
    });

  // 2. Readiness History
  const readinessHistory = snapshots.map((s) => ({
    date: new Date(s.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
    targetLabel: s.targetLabel || s.targetKey,
    readinessScore: s.overallReadinessScore ?? s.overallScore ?? 0,
    coverageScore: s.dimensions?.coverageScore ?? 0,
    confidenceScore: s.dimensions?.confidenceScore ?? 0
  }));

  // 3. Recurring Gaps across MatchResults
  const gapFreq = new Map();
  for (const m of matches) {
    for (const g of m.prioritizedGaps || m.missingGaps || []) {
      const sk = g.requiredSkill;
      if (sk) gapFreq.set(sk, (gapFreq.get(sk) || 0) + 1);
    }
    for (const w of m.weakAreas || []) {
      const sk = w.requiredSkill;
      if (sk) gapFreq.set(sk, (gapFreq.get(sk) || 0) + 1);
    }
  }
  const recurringGaps = Array.from(gapFreq.entries())
    .map(([skillName, occurrences]) => ({ skillName, occurrences }))
    .sort((a, b) => b.occurrences - a.occurrences)
    .slice(0, 10);

  // 4. Roadmap Progress
  let totalSteps = 0;
  let completedSteps = 0;
  let inProgressSteps = 0;
  for (const rr of readinessResults) {
    for (const step of rr.roadmap || []) {
      totalSteps += 1;
      if (step.status === 'COMPLETED' || step.completed) completedSteps += 1;
      else if (step.status === 'IN_PROGRESS') inProgressSteps += 1;
    }
  }

  // 5. Application Funnel & Source Effectiveness
  const stageCounts = {
    SAVED: 0,
    PREPARING: 0,
    APPLIED: 0,
    ASSESSMENT: 0,
    INTERVIEW: 0,
    OFFER: 0,
    REJECTED: 0
  };
  const sourceStatsMap = new Map();

  for (const opp of opportunities) {
    const norm = opp.status === 'INTERVIEWING'
      ? 'INTERVIEW'
      : (opp.status === 'ANALYZING' || opp.status === 'MATCHED' || opp.status === 'DISCOVERED')
      ? 'SAVED'
      : (opp.status || 'SAVED');

    if (stageCounts[norm] !== undefined) stageCounts[norm] += 1;

    const src = opp.source || 'MANUAL_PASTE';
    if (!sourceStatsMap.has(src)) {
      sourceStatsMap.set(src, { source: src, total: 0, totalScore: 0, scoredCount: 0, interviewsOrOffers: 0 });
    }
    const bucket = sourceStatsMap.get(src);
    bucket.total += 1;
    if (typeof opp.matchScore === 'number' && opp.matchScore > 0) {
      bucket.totalScore += opp.matchScore;
      bucket.scoredCount += 1;
    }
    if (['INTERVIEW', 'OFFER'].includes(norm)) {
      bucket.interviewsOrOffers += 1;
    }
  }

  const sourceEffectiveness = Array.from(sourceStatsMap.values()).map((b) => ({
    source: b.source,
    totalJobs: b.total,
    avgMatchScore: b.scoredCount > 0 ? Math.round(b.totalScore / b.scoredCount) : 0,
    interviewsOrOffers: b.interviewsOrOffers
  }));

  const applicationFunnel = Object.entries(stageCounts).map(([stage, count]) => ({ stage, count }));

  // 6. Assessment & Interview Practice Analytics
  const avgAssessmentScore = assessments.length > 0
    ? Math.round(assessments.reduce((a, s) => a + (s.overallScore || 0), 0) / assessments.length)
    : 0;
  const avgInterviewScore = interviews.length > 0
    ? Math.round(interviews.reduce((a, s) => a + (s.overallScore || 0), 0) / interviews.length)
    : 0;

  return {
    overview: {
      totalEvidenceRecords: evidences.length,
      totalOpportunities: opportunities.length,
      assessmentsCompleted: assessments.length,
      avgAssessmentScore,
      interviewsCompleted: interviews.length,
      avgInterviewScore
    },
    evidenceBySource,
    evidenceByKind,
    evidenceGrowth,
    readinessHistory,
    recurringGaps,
    roadmapProgress: {
      totalSteps,
      completedSteps,
      inProgressSteps,
      completionPercent: totalSteps > 0 ? Math.round((completedSteps / totalSteps) * 100) : 0
    },
    sourceEffectiveness,
    applicationFunnel
  };
}

module.exports = {
  getProgressAnalytics
};

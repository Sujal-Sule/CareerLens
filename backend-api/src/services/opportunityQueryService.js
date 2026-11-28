const mongoose = require('mongoose');
const Opportunity = require('../models/Opportunity');
const MatchResult = require('../models/MatchResult');
const ProcessingRun = require('../models/ProcessingRun');
const Skill = require('../models/Skill');
const Evidence = require('../models/Evidence');
const Application = require('../models/Application');
const { getOrComputeOpportunityMatch } = require('./matchingService');

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseListParam(val) {
  if (!val || val === 'ALL') return null;
  return String(val)
    .split(',')
    .map(item => item.trim())
    .filter(Boolean);
}

function parseSortTimestamp(dateVal, fallback) {
  if (!dateVal) return fallback;
  const parsed = Date.parse(dateVal);
  return Number.isNaN(parsed) ? fallback : parsed;
}

function assessOpportunityAttention(opp, match, latestRun) {
  const isFailed = opp.processingStatus === 'FAILED';
  const hasPlaceholderTitle =
    !opp.title ||
    opp.title === 'Untitled Role' ||
    opp.title === 'Analyzing Opportunity...';
  const hasPlaceholderCompany =
    !opp.company ||
    opp.company === 'Unknown Company' ||
    opp.company === 'Analyzing Company...';
  const missingRequirements =
    opp.processingStatus === 'COMPLETED' && (!opp.requirements || opp.requirements.length === 0);
  const incompleteMatchState =
    match && (match.analysisState === 'INCOMPLETE_JD' || match.analysisState === 'FAILED_JD');
  const isIncomplete =
    opp.processingStatus === 'COMPLETED' &&
    (hasPlaceholderTitle || hasPlaceholderCompany || missingRequirements || incompleteMatchState);
  const isStale = Boolean(match && match.isStale);

  const activePipelineStages = ['APPLIED', 'ASSESSMENT', 'INTERVIEW', 'INTERVIEWING'];
  let needsFollowUp = false;
  let staleDays = 0;
  if (activePipelineStages.includes(opp.status)) {
    const lastHistory = Array.isArray(opp.statusHistory) && opp.statusHistory.length > 0
      ? opp.statusHistory[opp.statusHistory.length - 1]
      : null;
    const lastActiveTime = lastHistory?.changedAt || opp.appliedAt || opp.updatedAt || opp.createdAt;
    if (lastActiveTime) {
      const diffMs = Date.now() - new Date(lastActiveTime).getTime();
      staleDays = Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
      if (staleDays >= 7) {
        needsFollowUp = true;
      }
    }
  }

  let reason = '';
  if (isFailed) {
    reason = opp.processingError || latestRun?.errorDetail || 'Job description extraction failed.';
  } else if (missingRequirements || incompleteMatchState) {
    reason = 'No structured job requirements were extracted. Review raw JD text or edit details and reprocess.';
  } else if (hasPlaceholderTitle || hasPlaceholderCompany) {
    reason = 'Title or employer could not be extracted reliably. Edit missing metadata.';
  } else if (needsFollowUp) {
    reason = `Application in ${opp.status} stage with no recent activity for ${staleDays} days. Follow-up recommended.`;
  } else if (isStale) {
    reason = 'Profile or evidence changed since last analysis. Match score can be refreshed.';
  }

  return {
    needsAttention: isFailed || isIncomplete || isStale || needsFollowUp,
    isFailed,
    isIncomplete,
    isStale,
    needsFollowUp,
    staleDays,
    reason
  };
}

function buildInboxItem(opp, match, latestRun) {
  const oppObj = opp.toObject ? opp.toObject() : { ...opp };
  const isCompleted = oppObj.processingStatus === 'COMPLETED';
  const attention = assessOpportunityAttention(oppObj, match, latestRun);

  const matchSummary = match
    ? {
        overallScore: match.overallScore,
        canScore: match.canScore !== false,
        analysisState: match.analysisState || 'READY',
        sparseEvidenceWarning: Boolean(match.sparseEvidenceWarning),
        isStale: Boolean(match.isStale),
        exactMatchCount: (match.exactMatches || []).length,
        semanticMatchCount: (match.semanticMatches || []).length,
        missingGapCount: (match.missingGaps || []).length,
        weakAreaCount: (match.weakAreas || []).length,
        strengthCount: (match.strengths || []).length,
        prioritizedGapCount: (match.prioritizedGaps || []).length,
        computedAt: match.computedAt || match.updatedAt || null
      }
    : {
        overallScore: isCompleted ? oppObj.matchScore || 0 : null,
        canScore: false,
        analysisState: oppObj.processingStatus === 'FAILED' ? 'FAILED_JD' : null,
        sparseEvidenceWarning: false,
        isStale: false,
        exactMatchCount: 0,
        semanticMatchCount: 0,
        missingGapCount: 0,
        weakAreaCount: 0,
        strengthCount: 0,
        prioritizedGapCount: 0,
        computedAt: null
      };

  const runSummary = latestRun
    ? {
        _id: latestRun._id,
        status: latestRun.status,
        taskType: latestRun.taskType,
        errorDetail: latestRun.errorDetail || '',
        attempts: latestRun.attempts || 0,
        createdAt: latestRun.createdAt,
        completedAt: latestRun.completedAt || null
      }
    : null;

  return {
    ...oppObj,
    requirementsCount: (oppObj.requirements || []).length,
    matchSummary,
    latestRun: runSummary,
    attention
  };
}

async function queryOpportunitiesInbox(userId, queryParams = {}) {
  const {
    search = '',
    status,
    processingStatus,
    source,
    analysisState,
    archived = 'false',
    attentionOnly,
    needsAttention,
    minScore,
    maxScore,
    sortBy = 'createdAt',
    order = 'desc',
    page = 1,
    limit = 50
  } = queryParams;

  const baseFilter = { user: userId };
  if (archived === 'true') {
    baseFilter.archived = true;
  } else if (archived === 'false') {
    baseFilter.archived = { $ne: true };
  }

  const allUserOpps = await Opportunity.find(baseFilter)
    .populate('sourceDocument', 'fileName fileType documentType processingStatus errorDetail createdAt')
    .sort({ createdAt: -1 });

  const oppIds = allUserOpps.map(o => o._id);

  const [matches, runs] = oppIds.length > 0
    ? await Promise.all([
        MatchResult.find({ user: userId, opportunity: { $in: oppIds } }),
        ProcessingRun.find({
          user: userId,
          'targetEntity.entityModel': 'Opportunity',
          'targetEntity.entityId': { $in: oppIds }
        }).sort({ createdAt: -1 })
      ])
    : [[], []];

  const matchByOppId = new Map(matches.map(m => [String(m.opportunity), m]));
  const latestRunByOppId = new Map();
  for (const run of runs) {
    const key = String(run.targetEntity?.entityId);
    if (key && !latestRunByOppId.has(key)) {
      latestRunByOppId.set(key, run);
    }
  }

  const enrichedAll = allUserOpps.map(opp => {
    const key = String(opp._id);
    return buildInboxItem(opp, matchByOppId.get(key) || null, latestRunByOppId.get(key) || null);
  });

  const facets = {
    totalAll: enrichedAll.length,
    byStatus: { SAVED: 0, ANALYZING: 0, MATCHED: 0, APPLIED: 0, INTERVIEWING: 0, OFFER: 0, REJECTED: 0 },
    byProcessingStatus: { PENDING: 0, PROCESSING: 0, COMPLETED: 0, FAILED: 0 },
    bySource: {},
    attentionCount: 0,
    failedCount: 0,
    incompleteCount: 0,
    staleCount: 0,
    needsFollowUpCount: 0
  };

  for (const item of enrichedAll) {
    if (item.status) facets.byStatus[item.status] = (facets.byStatus[item.status] || 0) + 1;
    if (item.processingStatus) facets.byProcessingStatus[item.processingStatus] = (facets.byProcessingStatus[item.processingStatus] || 0) + 1;
    if (item.source) facets.bySource[item.source] = (facets.bySource[item.source] || 0) + 1;
    if (item.attention.needsAttention) facets.attentionCount += 1;
    if (item.attention.isFailed) facets.failedCount += 1;
    if (item.attention.isIncomplete) facets.incompleteCount += 1;
    if (item.attention.isStale) facets.staleCount += 1;
    if (item.attention.needsFollowUp) facets.needsFollowUpCount += 1;
  }

  const statusList = parseListParam(status);
  const procList = parseListParam(processingStatus);
  const sourceList = parseListParam(source);
  const stateList = parseListParam(analysisState);
  const searchRegex = search && search.trim() ? new RegExp(escapeRegex(search.trim()), 'i') : null;
  const onlyAttention = attentionOnly === 'true' || needsAttention === 'true';
  const onlyFollowUp = queryParams.needsFollowUp === 'true';
  const minScoreNum = minScore !== undefined && minScore !== '' ? Number(minScore) : null;
  const maxScoreNum = maxScore !== undefined && maxScore !== '' ? Number(maxScore) : null;

  const filtered = enrichedAll.filter(item => {
    if (statusList && !statusList.includes(item.status)) return false;
    if (procList && !procList.includes(item.processingStatus)) return false;
    if (sourceList && !sourceList.includes(item.source)) return false;
    if (stateList && !stateList.includes(item.matchSummary?.analysisState)) return false;
    if (onlyAttention && !item.attention.needsAttention) return false;
    if (onlyFollowUp && !item.attention.needsFollowUp) return false;

    if (minScoreNum !== null && !Number.isNaN(minScoreNum)) {
      if (!item.matchSummary.canScore || (item.matchSummary.overallScore ?? -1) < minScoreNum) return false;
    }
    if (maxScoreNum !== null && !Number.isNaN(maxScoreNum)) {
      if (!item.matchSummary.canScore || (item.matchSummary.overallScore ?? 101) > maxScoreNum) return false;
    }

    if (searchRegex) {
      const haystacks = [
        item.title,
        item.company,
        item.location,
        item.description,
        item.rawText,
        ...(item.skills || [])
      ];
      if (!haystacks.some(val => val && searchRegex.test(String(val)))) {
        return false;
      }
    }

    return true;
  });

  const dir = order === 'asc' ? 1 : -1;
  filtered.sort((a, b) => {
    if (sortBy === 'matchScore') {
      const aScore = a.matchSummary?.canScore ? (a.matchSummary.overallScore ?? -1) : -1;
      const bScore = b.matchSummary?.canScore ? (b.matchSummary.overallScore ?? -1) : -1;
      if (aScore !== bScore) return (aScore - bScore) * dir;
    } else if (sortBy === 'title') {
      const cmp = (a.title || '').localeCompare(b.title || '');
      if (cmp !== 0) return cmp * dir;
    } else if (sortBy === 'company') {
      const cmp = (a.company || '').localeCompare(b.company || '');
      if (cmp !== 0) return cmp * dir;
    } else if (sortBy === 'deadline') {
      const fallback = dir === 1 ? Number.MAX_SAFE_INTEGER : Number.MIN_SAFE_INTEGER;
      const aTime = parseSortTimestamp(a.deadline, fallback);
      const bTime = parseSortTimestamp(b.deadline, fallback);
      if (aTime !== bTime) return (aTime - bTime) * dir;
    } else if (sortBy === 'updatedAt') {
      const diff = new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime();
      if (diff !== 0) return diff * dir;
    }

    return (new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()) * dir;
  });

  const safePage = Math.max(1, parseInt(page, 10) || 1);
  const safeLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 50));
  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / safeLimit));
  const startIndex = (safePage - 1) * safeLimit;
  const paginated = filtered.slice(startIndex, startIndex + safeLimit);

  return {
    opportunities: paginated,
    count: paginated.length,
    total,
    pagination: {
      total,
      page: safePage,
      limit: safeLimit,
      totalPages
    },
    facets
  };
}

async function buildEvidenceLookupForMatch(userId, match) {
  if (!match) return {};

  const matchedCanonicals = new Set();
  for (const m of (match.exactMatches || [])) {
    if (m.matchedCanonical) matchedCanonicals.add(m.matchedCanonical);
    if (m.requiredSkill) matchedCanonicals.add(m.requiredSkill);
  }
  for (const s of (match.semanticMatches || [])) {
    if (s.matchedCanonical) matchedCanonicals.add(s.matchedCanonical);
  }
  for (const w of (match.weakAreas || [])) {
    if (w.matchedCanonical) matchedCanonicals.add(w.matchedCanonical);
  }

  if (matchedCanonicals.size === 0) return {};

  const skills = await Skill.find({
    user: userId,
    name: { $in: Array.from(matchedCanonicals) }
  });

  if (skills.length === 0) return {};

  const skillIds = skills.map(s => s._id);
  const evidenceItems = await Evidence.find({
    user: userId,
    skill: { $in: skillIds }
  }).sort({ activityDate: -1 });

  const evBySkillId = new Map();
  for (const ev of evidenceItems) {
    const key = String(ev.skill);
    if (!evBySkillId.has(key)) evBySkillId.set(key, []);
    evBySkillId.get(key).push({
      _id: ev._id,
      title: ev.title,
      sourceType: ev.sourceType,
      evidenceKind: ev.evidenceKind,
      verificationMethod: ev.verificationMethod,
      verified: ev.verified,
      status: ev.status,
      strength: ev.strength,
      confidence: ev.confidence,
      activityDate: ev.activityDate,
      description: ev.description,
      contradictionNote: ev.contradictionNote || ''
    });
  }

  const lookup = {};
  for (const skill of skills) {
    lookup[skill.name] = {
      _id: skill._id,
      name: skill.name,
      category: skill.category,
      evidenceLevel: skill.evidenceLevel,
      confidenceScore: skill.confidenceScore,
      hasContradiction: Boolean(skill.hasContradiction),
      contradictionNote: skill.contradictionNote || '',
      latestActivityAt: skill.latestActivityAt || null,
      evidenceSummary: skill.evidenceSummary || {},
      evidence: (evBySkillId.get(String(skill._id)) || []).slice(0, 5)
    };
  }

  return lookup;
}

async function getOpportunityFullDetail(userId, opportunityId, { refreshMatch = false } = {}) {
  if (!mongoose.Types.ObjectId.isValid(opportunityId)) {
    return null;
  }

  const opportunity = await Opportunity.findOne({
    _id: opportunityId,
    user: userId
  }).populate('sourceDocument');

  if (!opportunity) return null;

  const [runs, application] = await Promise.all([
    ProcessingRun.find({
      user: userId,
      'targetEntity.entityModel': 'Opportunity',
      'targetEntity.entityId': opportunity._id
    }).sort({ createdAt: -1 }).limit(10),
    Application.findOne({ user: userId, opportunity: opportunity._id })
  ]);

  let match = null;
  try {
    match = await getOrComputeOpportunityMatch(userId, opportunity._id, refreshMatch);
  } catch (err) {
    match = await MatchResult.findOne({ user: userId, opportunity: opportunity._id });
  }

  const latestRun = runs[0] || null;
  const attention = assessOpportunityAttention(opportunity, match, latestRun);
  const evidenceLookup = await buildEvidenceLookupForMatch(userId, match);

  return {
    opportunity,
    sourceDocument: opportunity.sourceDocument || null,
    match,
    runs,
    application: application || null,
    evidenceLookup,
    attention
  };
}

module.exports = {
  assessOpportunityAttention,
  buildInboxItem,
  queryOpportunitiesInbox,
  getOpportunityFullDetail
};


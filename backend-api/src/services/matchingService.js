const crypto = require('crypto');
const axios = require('axios');
const { mlUrl, mlHeaders } = require('../config/ml');
const { traceAiOperation } = require('../instrumentation');
const Opportunity = require('../models/Opportunity');
const Skill = require('../models/Skill');
const Project = require('../models/Project');
const StudentProfile = require('../models/StudentProfile');
const MatchResult = require('../models/MatchResult');

const ENGINE_VERSION = 'part8-v1';

function makeOverrideKey(requiredSkill, matchedCanonical) {
  return `${requiredSkill || ''}::${matchedCanonical || ''}`.replace(/\./g, '_DOT_');
}

function hashPayload(data) {
  return crypto.createHash('sha256').update(JSON.stringify(data)).digest('hex').slice(0, 16);
}

function computeProfileVersion(skills, projects, profile) {
  const skillSignature = (skills || [])
    .map(s => ({
      name: s.name,
      score: s.confidenceScore || 0,
      level: s.evidenceLevel || 'CLAIMED',
      contradiction: Boolean(s.hasContradiction),
      count: s.evidenceSummary?.totalCount || 0
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const projectSignature = (projects || [])
    .map(p => ({
      title: p.title,
      technologies: (p.technologies || []).slice().sort()
    }))
    .sort((a, b) => String(a.title).localeCompare(String(b.title)));

  return hashPayload({
    skills: skillSignature,
    projects: projectSignature,
    headline: profile?.headline || '',
    experienceCount: (profile?.experience || []).length
  });
}

function computeJobVersion(opportunity) {
  const reqSig = (opportunity.requirements || []).map(r => ({
    skill: r.canonicalSkill || r.skill,
    importance: r.importance,
    category: r.category,
    verified: Boolean(r.userVerified)
  }));
  return hashPayload({
    status: opportunity.processingStatus,
    skills: (opportunity.skills || []).slice().sort(),
    requirements: reqSig
  });
}

function recalculateWithOverrides(rawMatch, overridesMap) {
  const exactMatches = [...(rawMatch.exactMatches || [])];
  const semanticMatches = [];
  const missingGaps = [...(rawMatch.missingGaps || [])];
  const strengths = [...(rawMatch.strengths || [])];
  const weakAreas = [...(rawMatch.weakAreas || [])];
  const requirementResults = [...(rawMatch.requirementResults || [])];

  const rejectOverrideTargets = new Set();
  const confirmOverrideTargets = new Set();

  for (const sem of (rawMatch.semanticMatches || [])) {
    const key = makeOverrideKey(sem.requiredSkill, sem.matchedCanonical);
    const override = overridesMap
      ? (typeof overridesMap.get === 'function' ? overridesMap.get(key) : overridesMap[key])
      : 'NONE';
    const status = override || 'NONE';

    if (status === 'REJECTED') {
      rejectOverrideTargets.add(sem.requiredSkill);
      missingGaps.push({
        requiredSkill: sem.requiredSkill,
        importance: sem.importance,
        supportingText: sem.supportingText,
        category: sem.category,
        gapType: 'CONFIRMED_GAP',
        unknownVsConfirmed: 'CONFIRMED_LACK',
        explanation: `Semantic relation (${sem.matchedCanonical} -> ${sem.requiredSkill}) rejected by user.`
      });
    } else if (status === 'CONFIRMED') {
      confirmOverrideTargets.add(sem.requiredSkill);
      semanticMatches.push({
        ...sem,
        score: 1.0,
        confidence: 1.0,
        isUncertain: false,
        userOverride: 'CONFIRMED',
        explanation: `${sem.explanation} (Confirmed by user)`
      });
      strengths.push({
        requirement: sem.requiredSkill,
        requiredSkill: sem.requiredSkill,
        matchedCanonical: sem.matchedCanonical,
        matchedSkill: sem.matchedSkill || sem.matchedCanonical,
        importance: sem.importance,
        matchedEvidenceLevel: sem.matchedEvidenceLevel || 'OBSERVED',
        matchedConfidenceScore: sem.matchedConfidenceScore,
        evidenceReference: `${sem.matchedCanonical} -> ${sem.requiredSkill} (User confirmed)`,
        explanation: `${sem.explanation} (Confirmed by user)`,
        supportingText: sem.supportingText || ''
      });
    } else {
      semanticMatches.push({
        ...sem,
        userOverride: 'NONE'
      });
    }
  }

  const filteredWeakAreas = weakAreas.filter(
    w => !(w.matchType === 'SEMANTIC' && (rejectOverrideTargets.has(w.requiredSkill) || confirmOverrideTargets.has(w.requiredSkill)))
  );

  const updatedReqResults = requirementResults.map(item => {
    if (item.matchType === 'SEMANTIC' && rejectOverrideTargets.has(item.requiredSkill)) {
      return {
        ...item,
        outcome: 'GAP',
        effectiveScore: 0,
        gapType: 'CONFIRMED_GAP',
        unknownVsConfirmed: 'CONFIRMED_LACK',
        isUncertain: false,
        explanation: `Semantic transfer (${item.matchedCanonical} -> ${item.requiredSkill}) rejected by user.`
      };
    }
    if (item.matchType === 'SEMANTIC' && confirmOverrideTargets.has(item.requiredSkill)) {
      return {
        ...item,
        outcome: 'STRONG_MATCH',
        effectiveScore: 1.0,
        gapType: null,
        unknownVsConfirmed: null,
        isUncertain: false,
        explanation: `${item.explanation} (Confirmed by user)`,
        suggestedAction: ''
      };
    }
    return item;
  });

  const rebuiltPrioritized = [];
  for (const r of updatedReqResults) {
    if (r.outcome === 'GAP') {
      rebuiltPrioritized.push({
        requiredSkill: r.requiredSkill,
        importance: r.importance,
        category: r.category,
        outcome: 'GAP',
        gapType: r.gapType || 'NO_EVIDENCE',
        unknownVsConfirmed: r.unknownVsConfirmed || 'UNKNOWN_OR_INSUFFICIENT',
        severity: r.importance === 'REQUIRED' ? 100 : 45,
        explanation: r.explanation,
        suggestedAction: r.suggestedAction || `Build or log evidence for ${r.requiredSkill}.`
      });
    } else if (r.outcome === 'WEAK_MATCH') {
      rebuiltPrioritized.push({
        requiredSkill: r.requiredSkill,
        importance: r.importance,
        category: r.category,
        outcome: 'WEAK_MATCH',
        gapType: r.gapType || 'CLAIMED_ONLY',
        unknownVsConfirmed: 'UNKNOWN_OR_INSUFFICIENT',
        severity: (r.importance === 'REQUIRED' ? 100 : 45) * (1 - (r.effectiveScore || 0.5)) * 0.85,
        explanation: r.explanation,
        suggestedAction: r.suggestedAction || `Strengthen evidence for ${r.requiredSkill}.`
      });
    }
  }
  rebuiltPrioritized.sort((a, b) => b.severity - a.severity);
  const prioritizedGaps = rebuiltPrioritized.slice(0, 12).map((item, idx) => ({ ...item, rank: idx + 1 }));

  let weightedSum = 0;
  let totalWeight = 0;

  for (const m of exactMatches) {
    const w = m.importance === 'REQUIRED' ? 1.0 : 0.45;
    totalWeight += w;
    weightedSum += w * (typeof m.score === 'number' ? m.score : 1.0);
  }
  for (const m of semanticMatches) {
    const w = m.importance === 'REQUIRED' ? 1.0 : 0.45;
    totalWeight += w;
    weightedSum += w * (m.score || 0);
  }
  for (const g of missingGaps) {
    const w = g.importance === 'REQUIRED' ? 1.0 : 0.45;
    totalWeight += w;
  }

  const canScore = rawMatch.canScore !== false;
  const overallScore = (canScore && totalWeight > 0)
    ? Math.min(100, Math.max(0, Math.round((weightedSum / totalWeight) * 100)))
    : 0;

  return {
    overallScore,
    canScore,
    analysisState: rawMatch.analysisState || 'READY',
    sparseEvidenceWarning: Boolean(rawMatch.sparseEvidenceWarning),
    scoreDisclaimer: rawMatch.scoreDisclaimer || 'Evidence-backed compatibility index based on available records; not a hiring probability.',
    exactMatches,
    semanticMatches,
    missingGaps,
    strengths,
    weakAreas: filteredWeakAreas,
    requirementResults: updatedReqResults,
    prioritizedGaps
  };
}

async function getOrComputeOpportunityMatch(userId, opportunityId, forceRecompute = false) {
  const opportunity = await Opportunity.findOne({ _id: opportunityId, user: userId });
  if (!opportunity) {
    throw new Error('Opportunity not found');
  }

  const [skills, projects, profile, existingMatch] = await Promise.all([
    Skill.find({ user: userId }),
    Project.find({ user: userId }),
    StudentProfile.findOne({ user: userId }),
    MatchResult.findOne({ user: userId, opportunity: opportunityId })
  ]);

  const profileVersion = computeProfileVersion(skills, projects, profile);
  const jobVersion = computeJobVersion(opportunity);

  if (
    !forceRecompute &&
    existingMatch &&
    existingMatch.engineVersion === ENGINE_VERSION &&
    !existingMatch.isStale &&
    existingMatch.profileVersion === profileVersion &&
    existingMatch.jobVersion === jobVersion
  ) {
    return existingMatch;
  }

  const candidateSkillSet = new Set();
  const candidateGraph = [];

  for (const s of skills) {
    if (s.name) {
      if (s.evidenceLevel !== 'NONE' && (s.confidenceScore || 0) > 0) {
        candidateSkillSet.add(s.name);
      }
      candidateGraph.push({
        canonical: s.name,
        confidenceScore: s.confidenceScore ?? 0,
        evidenceLevel: s.evidenceLevel || 'CLAIMED',
        hasContradiction: Boolean(s.hasContradiction),
        contradictionNote: s.contradictionNote || '',
        evidenceCount: s.evidenceSummary?.totalCount || 0,
        latestActivityAt: s.latestActivityAt || null
      });
    }
  }

  for (const p of projects) {
    for (const t of (p.technologies || [])) {
      candidateSkillSet.add(t);
    }
  }
  if (profile && profile.projects) {
    for (const p of profile.projects) {
      for (const t of (p.technologies || [])) {
        candidateSkillSet.add(t);
      }
    }
  }

  const contextParts = [];
  if (profile?.headline) contextParts.push(profile.headline);
  for (const p of projects) {
    if (p.title) contextParts.push(p.title);
    if (p.description) contextParts.push(p.description);
  }
  if (profile?.projects) {
    for (const p of profile.projects) {
      if (p.title) contextParts.push(p.title);
      if (p.description) contextParts.push(p.description);
    }
  }
  if (profile?.experience) {
    for (const e of profile.experience) {
      if (e.title) contextParts.push(e.title);
      if (e.description) contextParts.push(e.description);
    }
  }

  const skillReqs = (opportunity.requirements || [])
    .filter(r => !r.category || r.category === 'TECHNICAL_SKILL' || r.category === 'NONTECHNICAL_SKILL')
    .map(r => ({
      skill: r.canonicalSkill || r.skill,
      canonicalSkill: r.canonicalSkill || r.skill,
      importance: r.importance,
      supportingText: r.supportingText,
      category: r.category
    }));

  if (skillReqs.length === 0 && (opportunity.skills || []).length > 0) {
    for (const s of opportunity.skills) {
      skillReqs.push({
        skill: s,
        canonicalSkill: s,
        importance: 'REQUIRED',
        supportingText: '',
        category: 'TECHNICAL_SKILL'
      });
    }
  }

  const mlRes = await traceAiOperation(
    {
      name: 'api.jd.match',
      feature: 'jd-match',
      userId: String(userId),
      sessionId: String(opportunityId),
      input: {
        opportunityId: String(opportunityId),
        candidateSkillsCount: candidateSkillSet.size,
        requirementsCount: skillReqs.length
      }
    },
    async (span) => {
      const res = await axios.post(
        mlUrl('/match/semantic'),
        {
          candidate_skills: Array.from(candidateSkillSet),
          candidate_graph: candidateGraph,
          requirements: skillReqs,
          candidate_context_text: contextParts.join('. '),
          opportunity_state: { processingStatus: opportunity.processingStatus }
        },
        { headers: mlHeaders(userId, opportunityId) }
      );
      span.update({
        output: {
          overallScore: res.data?.overallScore,
          analysisState: res.data?.analysisState
        }
      });
      return res;
    }
  );

  const overridesMap = existingMatch?.semanticOverrides || new Map();
  const resolved = recalculateWithOverrides(mlRes.data, overridesMap);

  const normalizedStrengths = (resolved.strengths || []).map(st => ({
    requirement: st.requiredSkill || st.requirement,
    requiredSkill: st.requiredSkill || st.requirement,
    matchedCanonical: st.matchedCanonical || st.matchedSkill,
    matchedSkill: st.matchedSkill || st.matchedCanonical,
    importance: st.importance || 'REQUIRED',
    matchedEvidenceLevel: st.matchedEvidenceLevel || 'OBSERVED',
    matchedConfidenceScore: st.matchedConfidenceScore,
    evidenceReference: st.evidenceReference || st.explanation || 'Direct evidence match',
    explanation: st.explanation || '',
    supportingText: st.supportingText || ''
  }));

  const gaps = resolved.missingGaps.map(g => ({
    requirement: g.requiredSkill,
    importance: g.importance,
    missingSkill: g.requiredSkill,
    suggestedAction: `Acquire or document evidence for ${g.requiredSkill}`
  }));

  let aiSummary = '';
  if (resolved.analysisState === 'FAILED_JD') {
    aiSummary = 'Compatibility unavailable because job description extraction failed.';
  } else if (resolved.analysisState === 'INCOMPLETE_JD') {
    aiSummary = 'Compatibility unavailable because no structured requirements were extracted from this job description.';
  } else if (resolved.analysisState === 'EMPTY_PROFILE') {
    aiSummary = 'No skills or supporting evidence on your profile yet. Add your resume, skills, or projects to compute compatibility.';
  } else {
    aiSummary = `Compatibility: ${resolved.overallScore}% (${normalizedStrengths.length} strong matches, ${resolved.weakAreas.length} weak/unverified areas, ${resolved.missingGaps.length} gaps).`;
    if (resolved.sparseEvidenceWarning) {
      aiSummary += ' Note: profile evidence is currently sparse or claim-only.';
    }
  }

  const saved = await MatchResult.findOneAndUpdate(
    { user: userId, opportunity: opportunityId },
    {
      $set: {
        overallScore: resolved.overallScore,
        canScore: resolved.canScore,
        analysisState: resolved.analysisState,
        sparseEvidenceWarning: resolved.sparseEvidenceWarning,
        scoreDisclaimer: resolved.scoreDisclaimer,
        exactMatches: resolved.exactMatches,
        semanticMatches: resolved.semanticMatches,
        missingGaps: resolved.missingGaps,
        strengths: normalizedStrengths,
        weakAreas: resolved.weakAreas,
        requirementResults: resolved.requirementResults,
        prioritizedGaps: resolved.prioritizedGaps,
        gaps,
        aiSummary,
        profileVersion,
        jobVersion,
        engineVersion: ENGINE_VERSION,
        computedAt: new Date(),
        isStale: false
      }
    },
    { upsert: true, returnDocument: 'after' }
  );

  await Opportunity.findByIdAndUpdate(opportunityId, {
    matchScore: resolved.overallScore
  });

  return saved;
}

async function computeOpportunityMatch(userId, opportunityId) {
  return getOrComputeOpportunityMatch(userId, opportunityId, true);
}

module.exports = {
  computeOpportunityMatch,
  getOrComputeOpportunityMatch,
  recalculateWithOverrides,
  computeProfileVersion,
  computeJobVersion,
  makeOverrideKey
};

const axios = require('axios');
const { mlUrl, mlHeaders } = require('../config/ml');
const Skill = require('../models/Skill');
const Evidence = require('../models/Evidence');
const Project = require('../models/Project');
const SourceDocument = require('../models/SourceDocument');
const StudentProfile = require('../models/StudentProfile');
const Opportunity = require('../models/Opportunity');
const MatchResult = require('../models/MatchResult');
const {
  adaptResumeExtraction,
  adaptProject,
  adaptManualSkill,
  adaptGitHubObservation,
  adaptAssessmentResult,
  adaptInterviewResult
} = require('./evidenceAdapters');

let catalogCache = { expiresAt: 0, byCanonical: {} };

async function getSkillCatalogGraph() {
  const now = Date.now();
  if (catalogCache.expiresAt > now && Object.keys(catalogCache.byCanonical).length > 0) {
    return catalogCache.byCanonical;
  }
  try {
    const res = await axios.get(mlUrl('/skills/catalog'), { timeout: 3000 });
    const entries = res.data?.skills || [];
    const map = {};
    for (const item of entries) {
      map[item.canonical] = {
        category: item.category || 'Technical',
        aliases: item.aliases || [],
        capabilities: item.capabilities || [],
        related: item.related || {}
      };
    }
    catalogCache = { expiresAt: now + 60000, byCanonical: map };
    return map;
  } catch (err) {
    return catalogCache.byCanonical || {};
  }
}

async function normalizeSkillsBatch(rawNames, userId) {
  const uniqueNames = [...new Set((rawNames || []).map(s => String(s || '').trim()).filter(Boolean))];
  if (uniqueNames.length === 0) return {};

  try {
    const res = await axios.post(
      mlUrl('/skills/normalize'),
      { skills: uniqueNames },
      { timeout: 4000, headers: mlHeaders(userId) }
    );
    const map = {};
    for (const entry of (res.data?.normalized || [])) {
      map[entry.raw] = {
        canonical: entry.canonical || entry.raw,
        category: entry.category || 'Uncategorized',
        confidence: entry.confidence || 0.85,
        isUncertain: Boolean(entry.isUncertain)
      };
    }
    return map;
  } catch (err) {
    const fallback = {};
    for (const name of uniqueNames) {
      fallback[name] = { canonical: name, category: 'Uncategorized', confidence: 0.7, isUncertain: true };
    }
    return fallback;
  }
}

function computeRecencyFactor(activityDate, now = new Date()) {
  if (!activityDate) return { factor: 0.9, isOutdated: false };
  const ms = now.getTime() - new Date(activityDate).getTime();
  const days = Math.max(0, ms / (1000 * 60 * 60 * 24));
  if (days <= 365) return { factor: 1.0, isOutdated: false };
  if (days <= 730) return { factor: 0.90, isOutdated: false };
  if (days <= 1095) return { factor: 0.78, isOutdated: true };
  return { factor: 0.65, isOutdated: true };
}

function computeSkillMetrics(evidenceDocs) {
  const nonArchived = (evidenceDocs || []).filter(e => e.status !== 'ARCHIVED');
  if (nonArchived.length === 0) {
    return {
      confidenceScore: 0,
      evidenceLevel: 'NONE',
      evidenceSummary: {
        totalCount: 0,
        claimCount: 0,
        observedCount: 0,
        demonstratedCount: 0,
        outdatedCount: 0,
        conflictedCount: 0
      },
      latestActivityAt: null,
      highestVerificationMethod: 'NONE',
      hasContradiction: false,
      contradictionNote: ''
    };
  }

  let claimCount = 0;
  let observedCount = 0;
  let demonstratedCount = 0;
  let outdatedCount = 0;
  let conflictedCount = 0;
  let latestActivityAt = null;

  const usableScores = { CLAIMED: [], OBSERVED: [], DEMONSTRATED: [] };
  const conflictNotes = [];
  const methodPriority = ['ASSESSMENT_RUBRIC', 'INTERVIEW_EVAL', 'GITHUB_ACTIVITY', 'PROJECT_ARTIFACT', 'USER_VERIFIED', 'DOCUMENT_PARSE', 'SELF_ATTESTED', 'NONE'];
  let bestMethodIdx = methodPriority.length - 1;

  for (const ev of nonArchived) {
    const kind = ev.evidenceKind || 'CLAIMED';
    if (kind === 'CLAIMED') claimCount += 1;
    else if (kind === 'OBSERVED') observedCount += 1;
    else if (kind === 'DEMONSTRATED') demonstratedCount += 1;

    const actDate = ev.activityDate ? new Date(ev.activityDate) : new Date(ev.updatedAt || ev.createdAt || Date.now());
    if (!latestActivityAt || actDate > latestActivityAt) {
      latestActivityAt = actDate;
    }

    const recency = computeRecencyFactor(actDate);
    const isMarkedOutdated = ev.status === 'OUTDATED' || recency.isOutdated;
    if (isMarkedOutdated) outdatedCount += 1;

    if (ev.status === 'CONFLICTED') {
      conflictedCount += 1;
      if (ev.contradictionNote) conflictNotes.push(ev.contradictionNote);
      continue;
    }

    const idx = methodPriority.indexOf(ev.verificationMethod || 'NONE');
    if (idx !== -1 && idx < bestMethodIdx) bestMethodIdx = idx;

    const verifyBoost = ev.verified ? 1.05 : 1.0;
    const statusFactor = ev.status === 'OUTDATED' ? 0.72 : recency.factor;
    const effective = Math.min(1, (ev.strength || 0.45) * statusFactor * verifyBoost);
    usableScores[kind].push(effective);
  }

  if (usableScores.DEMONSTRATED.some(s => s <= 0.35) && (claimCount > 0 || observedCount > 0)) {
    if (conflictedCount === 0) conflictedCount = 1;
    conflictNotes.push('Low demonstrated performance conflicts with claimed or observed skill usage.');
  }

  let rawScore = 0;
  let evidenceLevel = 'NONE';

  if (usableScores.DEMONSTRATED.length > 0) {
    evidenceLevel = 'DEMONSTRATED';
    const maxDemo = Math.max(...usableScores.DEMONSTRATED);
    const corroboration = Math.min(0.08, (usableScores.OBSERVED.length * 0.04) + (usableScores.CLAIMED.length * 0.02));
    rawScore = Math.min(0.98, maxDemo + corroboration);
  } else if (usableScores.OBSERVED.length > 0) {
    evidenceLevel = 'OBSERVED';
    const maxObs = Math.max(...usableScores.OBSERVED);
    const extraObs = Math.max(0, usableScores.OBSERVED.length - 1);
    const corroboration = Math.min(0.14, (extraObs * 0.05) + (usableScores.CLAIMED.length * 0.04));
    rawScore = Math.min(0.86, maxObs + corroboration);
  } else if (usableScores.CLAIMED.length > 0) {
    evidenceLevel = 'CLAIMED';
    const maxClaim = Math.max(...usableScores.CLAIMED);
    const extraClaims = Math.max(0, usableScores.CLAIMED.length - 1);
    rawScore = Math.min(0.65, maxClaim + Math.min(0.12, extraClaims * 0.08));
  }

  let confidenceScore = Math.round(rawScore * 100);
  if (conflictedCount > 0) {
    const baseIfZero = confidenceScore > 0 ? confidenceScore : 35;
    confidenceScore = Math.max(15, baseIfZero - conflictedCount * 18);
  }

  return {
    confidenceScore: Math.max(0, Math.min(100, confidenceScore)),
    evidenceLevel,
    evidenceSummary: {
      totalCount: nonArchived.length,
      claimCount,
      observedCount,
      demonstratedCount,
      outdatedCount,
      conflictedCount
    },
    latestActivityAt,
    highestVerificationMethod: methodPriority[bestMethodIdx] || 'NONE',
    hasContradiction: conflictedCount > 0,
    contradictionNote: conflictNotes.join(' ').trim()
  };
}

async function recomputeSkill(userId, skillId) {
  const skill = await Skill.findOne({ _id: skillId, user: userId });
  if (!skill) return null;

  const evidenceDocs = await Evidence.find({ user: userId, skill: skillId });
  const metrics = computeSkillMetrics(evidenceDocs);

  skill.confidenceScore = metrics.confidenceScore;
  skill.evidenceLevel = metrics.evidenceLevel;
  skill.evidenceSummary = metrics.evidenceSummary;
  skill.latestActivityAt = metrics.latestActivityAt;
  skill.highestVerificationMethod = metrics.highestVerificationMethod;
  skill.hasContradiction = metrics.hasContradiction;
  skill.contradictionNote = metrics.contradictionNote;
  await skill.save();
  await MatchResult.updateMany({ user: userId }, { $set: { isStale: true } });
  return skill;
}

async function ensureSkillNode(userId, canonicalName, category) {
  const updateOps = {
    $setOnInsert: { user: userId, name: canonicalName, confidenceScore: 0, evidenceLevel: 'NONE' }
  };
  if (category && category !== 'Uncategorized' && category !== 'General' && category !== 'Technical') {
    updateOps.$set = { category };
  } else {
    updateOps.$setOnInsert.category = category || 'Technical';
  }
  return Skill.findOneAndUpdate(
    { user: userId, name: canonicalName },
    updateOps,
    { upsert: true, returnDocument: 'after' }
  );
}

async function applyAdapterItems(userId, adapterItems, staleQueryFilter) {
  const rawNames = adapterItems.map(i => i.skillName);
  const [normMap, catalog] = await Promise.all([
    normalizeSkillsBatch(rawNames, userId),
    getSkillCatalogGraph()
  ]);

  const impactedSkillIds = new Set();
  const activeFingerprints = new Set();

  const existingMatching = await Evidence.find(staleQueryFilter);
  for (const existing of existingMatching) {
    impactedSkillIds.add(String(existing.skill));
  }

  for (const item of adapterItems) {
    if (!item.skillName) continue;
    const norm = normMap[item.skillName] || { canonical: item.skillName, category: item.category };
    const canonicalName = norm.canonical;
    const catalogMeta = catalog[canonicalName];
    const resolvedCategory = catalogMeta?.category || norm.category || item.category || 'Technical';

    const skillDoc = await ensureSkillNode(userId, canonicalName, resolvedCategory);
    const skillIdStr = String(skillDoc._id);
    impactedSkillIds.add(skillIdStr);

    const canonicalFingerprint = `${item.sourceType.toLowerCase()}:${item.sourceReference}:${canonicalName.toLowerCase()}`;
    const finalFingerprint = item.adapter === 'manual' ? item.fingerprint : canonicalFingerprint;
    activeFingerprints.add(`${skillIdStr}::${finalFingerprint}`);

    await Evidence.findOneAndUpdate(
      { user: userId, skill: skillDoc._id, fingerprint: finalFingerprint },
      {
        $set: {
          user: userId,
          skill: skillDoc._id,
          sourceType: item.sourceType,
          evidenceKind: item.evidenceKind,
          adapter: item.adapter,
          sourceReference: item.sourceReference,
          sourceModel: item.sourceModel,
          fingerprint: finalFingerprint,
          title: item.title,
          description: item.description,
          strength: item.strength,
          confidence: item.confidence,
          activityDate: item.activityDate,
          verificationMethod: item.verificationMethod,
          verified: item.verified,
          status: item.status,
          contradictionNote: item.contradictionNote,
          metadata: item.metadata
        }
      },
      { upsert: true, returnDocument: 'after' }
    );
  }

  for (const existing of existingMatching) {
    const key = `${String(existing.skill)}::${existing.fingerprint}`;
    if (!activeFingerprints.has(key)) {
      await Evidence.deleteOne({ _id: existing._id });
    }
  }

  for (const sId of impactedSkillIds) {
    await recomputeSkill(userId, sId);
  }
}

async function reconcileSourceEvidence(userId, sourceType, sourceReference, adapterItems) {
  return applyAdapterItems(
    userId,
    adapterItems,
    { user: userId, sourceType, sourceReference: String(sourceReference) }
  );
}

async function replaceSourceTypeEvidence(userId, sourceType, adapterItems) {
  return applyAdapterItems(userId, adapterItems, { user: userId, sourceType });
}

async function removeSourceEvidence(userId, sourceType, sourceReference) {
  const query = { user: userId, sourceType, sourceReference: String(sourceReference) };
  const docs = await Evidence.find(query);
  if (docs.length === 0) return [];
  const skillIds = [...new Set(docs.map(d => String(d.skill)))];
  await Evidence.deleteMany(query);
  const updated = [];
  for (const sId of skillIds) {
    const sk = await recomputeSkill(userId, sId);
    if (sk) updated.push(sk);
  }
  return updated;
}

async function ingestManualSkillEvidence(userId, payload) {
  const item = adaptManualSkill({
    skillName: payload.skillName || payload.name,
    category: payload.category,
    description: payload.description,
    strength: payload.strength ?? (payload.evidenceKind === 'OBSERVED' ? 0.68 : 0.42),
    verified: Boolean(payload.verified),
    sourceReference: payload.sourceReference || 'manual-ui',
    activityDate: payload.activityDate || new Date(),
    evidenceKind: payload.evidenceKind || 'CLAIMED',
    sourceType: payload.sourceType || 'MANUAL'
  });

  const normMap = await normalizeSkillsBatch([item.skillName], userId);
  const catalog = await getSkillCatalogGraph();
  const norm = normMap[item.skillName] || { canonical: item.skillName, category: item.category };
  const canonical = norm.canonical;
  const category = catalog[canonical]?.category || norm.category || item.category || 'Technical';

  const skillDoc = await ensureSkillNode(userId, canonical, category);

  const evidenceDoc = await Evidence.create({
    user: userId,
    skill: skillDoc._id,
    sourceType: item.sourceType,
    evidenceKind: item.evidenceKind,
    adapter: item.adapter,
    sourceReference: item.sourceReference,
    sourceModel: item.sourceModel,
    fingerprint: item.fingerprint,
    title: item.title,
    description: item.description,
    strength: item.strength,
    confidence: item.confidence,
    activityDate: item.activityDate,
    verificationMethod: item.verificationMethod,
    verified: item.verified,
    status: item.status,
    metadata: item.metadata
  });

  const updatedSkill = await recomputeSkill(userId, skillDoc._id);
  return { skill: updatedSkill, evidence: evidenceDoc };
}

async function ingestAdapterPayload(userId, adapterType, payload) {
  let items = [];
  let sourceType = 'MANUAL';
  let sourceReference = payload.sourceReference || 'adapter-input';

  if (adapterType === 'github') {
    sourceType = 'GITHUB';
    items = [adaptGitHubObservation(payload)];
    sourceReference = items[0].sourceReference;
  } else if (adapterType === 'assessment') {
    sourceType = 'ASSESSMENT';
    items = [adaptAssessmentResult(payload)];
    sourceReference = items[0].sourceReference;
  } else if (adapterType === 'interview') {
    sourceType = 'INTERVIEW';
    items = [adaptInterviewResult(payload)];
    sourceReference = items[0].sourceReference;
  } else if (adapterType === 'project') {
    sourceType = 'PROJECT';
    items = adaptProject({ project: payload, activityDate: payload.activityDate });
    sourceReference = String(payload._id || sourceReference);
  } else {
    return ingestManualSkillEvidence(userId, payload);
  }

  await reconcileSourceEvidence(userId, sourceType, sourceReference, items);
  return { ingested: items.length };
}

async function updateEvidenceItem(userId, evidenceId, updates) {
  const ev = await Evidence.findOne({ _id: evidenceId, user: userId });
  if (!ev) return null;

  if (updates.status && ['ACTIVE', 'OUTDATED', 'CONFLICTED', 'ARCHIVED'].includes(updates.status)) {
    ev.status = updates.status;
  }
  if (typeof updates.verified === 'boolean') {
    ev.verified = updates.verified;
    if (updates.verified && ev.verificationMethod === 'NONE') {
      ev.verificationMethod = 'USER_VERIFIED';
    }
  }
  if (updates.contradictionNote !== undefined) ev.contradictionNote = updates.contradictionNote;
  if (updates.description !== undefined) ev.description = updates.description;
  if (updates.activityDate) ev.activityDate = new Date(updates.activityDate);

  await ev.save();
  const skill = await recomputeSkill(userId, ev.skill);
  return { evidence: ev, skill };
}

async function deleteEvidenceItem(userId, evidenceId) {
  const ev = await Evidence.findOneAndDelete({ _id: evidenceId, user: userId });
  if (!ev) return null;
  const skill = await recomputeSkill(userId, ev.skill);
  return { deletedEvidenceId: evidenceId, skill };
}

async function syncUserEvidenceGraph(userId) {
  const [latestResume, projects, profile, existingSkills] = await Promise.all([
    SourceDocument.findOne({ user: userId, documentType: 'RESUME', processingStatus: 'COMPLETED' }).sort({ createdAt: -1 }),
    Project.find({ user: userId }),
    StudentProfile.findOne({ user: userId }),
    Skill.find({ user: userId })
  ]);

  if (latestResume && latestResume.parsedContent) {
    const resumeItems = adaptResumeExtraction({
      documentId: latestResume._id,
      fileName: latestResume.fileName,
      extractedData: latestResume.parsedContent,
      activityDate: latestResume.createdAt
    });
    await replaceSourceTypeEvidence(userId, 'RESUME', resumeItems);
  }

  let activeProjects = projects || [];
  if (activeProjects.length === 0 && profile?.projects?.length > 0) {
    for (const pp of profile.projects) {
      if (!pp.title) continue;
      const created = await Project.findOneAndUpdate(
        { user: userId, title: pp.title },
        {
          $setOnInsert: {
            user: userId,
            title: pp.title,
            description: pp.description || '',
            technologies: pp.technologies || [],
            url: pp.link || '',
            repositoryUrl: pp.repository || '',
            source: 'RESUME_EXTRACTION'
          }
        },
        { upsert: true, returnDocument: 'after' }
      );
      activeProjects.push(created);
    }
  }

  for (const proj of activeProjects) {
    const projItems = adaptProject({ project: proj, activityDate: proj.updatedAt || proj.createdAt });
    await reconcileSourceEvidence(userId, 'PROJECT', proj._id.toString(), projItems);
  }

  const catalog = await getSkillCatalogGraph();
  const refreshedSkills = await Skill.find({ user: userId });
  const rawNames = refreshedSkills.map(s => s.name);
  const normMap = await normalizeSkillsBatch(rawNames, userId);

  for (const sk of refreshedSkills) {
    const norm = normMap[sk.name];
    if (norm && norm.canonical && norm.canonical !== sk.name) {
      const collision = refreshedSkills.find(other => other.name === norm.canonical && String(other._id) !== String(sk._id));
      if (collision) {
        await Evidence.updateMany({ user: userId, skill: sk._id }, { $set: { skill: collision._id } });
        await Skill.deleteOne({ _id: sk._id });
        await recomputeSkill(userId, collision._id);
        continue;
      }
      sk.name = norm.canonical;
    }
    const targetCat = catalog[sk.name]?.category || norm?.category;
    if (targetCat && (!sk.category || sk.category === 'Technical' || sk.category === 'General')) {
      sk.category = targetCat;
    }
    await sk.save();

    const evCount = await Evidence.countDocuments({ user: userId, skill: sk._id });
    if (evCount === 0) {
      await Evidence.create({
        user: userId,
        skill: sk._id,
        sourceType: 'MANUAL',
        evidenceKind: 'CLAIMED',
        adapter: 'manual',
        sourceReference: 'profile-baseline',
        sourceModel: 'StudentProfile',
        fingerprint: `baseline:${sk.name.toLowerCase()}`,
        title: `Profile Skill Claim: ${sk.name}`,
        description: `Tracked on student profile prior to source linking.`,
        strength: 0.45,
        confidence: 0.65,
        activityDate: sk.createdAt || new Date(),
        verificationMethod: 'SELF_ATTESTED',
        verified: false
      });
    }
    await recomputeSkill(userId, sk._id);
  }

  return getStudentSkillGraph(userId, true);
}

async function getStudentSkillGraph(userId, skipAutoSync = false) {
  let [skills, evidenceDocs, projects, opportunities, catalog] = await Promise.all([
    Skill.find({ user: userId }).sort({ confidenceScore: -1, name: 1 }),
    Evidence.find({ user: userId }).sort({ activityDate: -1, createdAt: -1 }),
    Project.find({ user: userId }).sort({ updatedAt: -1 }),
    Opportunity.find({ user: userId, processingStatus: 'COMPLETED' }).select('title company requirements skills'),
    getSkillCatalogGraph()
  ]);

  if (!skipAutoSync && evidenceDocs.length === 0 && (skills.length > 0 || projects.length > 0)) {
    return syncUserEvidenceGraph(userId);
  }

  const evidenceBySkill = {};
  for (const ev of evidenceDocs) {
    const k = String(ev.skill);
    if (!evidenceBySkill[k]) evidenceBySkill[k] = [];
    evidenceBySkill[k].push(ev);
  }

  const skillNameMap = {};
  for (const sk of skills) {
    skillNameMap[sk.name] = sk;
  }

  const jobReqsBySkill = {};
  const jobToRequirementEdges = [];
  for (const opp of opportunities) {
    for (const req of (opp.requirements || [])) {
      const targetName = req.canonicalSkill || req.skill;
      if (!targetName) continue;
      if (!jobReqsBySkill[targetName]) jobReqsBySkill[targetName] = [];
      jobReqsBySkill[targetName].push({
        opportunityId: opp._id,
        title: opp.title,
        company: opp.company,
        importance: req.importance || 'REQUIRED'
      });
      jobToRequirementEdges.push({
        jobId: opp._id,
        jobTitle: opp.title,
        company: opp.company,
        requiredSkill: targetName,
        importance: req.importance || 'REQUIRED',
        category: req.category || 'TECHNICAL_SKILL'
      });
    }
  }

  const skillToSkillEdges = [];
  const studentToSkillEdges = [];
  const skillToEvidenceEdges = [];

  const enrichedSkills = skills.map(sk => {
    const items = evidenceBySkill[String(sk._id)] || [];
    const relObj = catalog[sk.name]?.related || {};
    const relatedSkills = Object.entries(relObj)
      .map(([target, weight]) => {
        skillToSkillEdges.push({ from: sk.name, to: target, weight });
        const owned = skillNameMap[target];
        return {
          canonical: target,
          weight,
          studentHasSkill: Boolean(owned),
          studentConfidence: owned ? owned.confidenceScore : 0
        };
      })
      .sort((a, b) => b.weight - a.weight);

    studentToSkillEdges.push({
      skillId: sk._id,
      skillName: sk.name,
      confidenceScore: sk.confidenceScore,
      evidenceLevel: sk.evidenceLevel || 'NONE',
      latestActivityAt: sk.latestActivityAt
    });

    for (const ev of items) {
      skillToEvidenceEdges.push({
        skillId: sk._id,
        skillName: sk.name,
        evidenceId: ev._id,
        sourceType: ev.sourceType,
        evidenceKind: ev.evidenceKind,
        status: ev.status,
        activityDate: ev.activityDate
      });
    }

    return {
      ...sk.toObject(),
      evidence: items.map(ev => {
        const recency = computeRecencyFactor(ev.activityDate || ev.updatedAt || ev.createdAt);
        return {
          ...ev.toObject(),
          recencyFactor: recency.factor,
          isOutdatedByAge: recency.isOutdated
        };
      }),
      relatedSkills,
      capabilities: catalog[sk.name]?.capabilities || [],
      requiredByJobs: jobReqsBySkill[sk.name] || []
    };
  });

  let latestActivityAt = null;
  for (const s of enrichedSkills) {
    if (s.latestActivityAt && (!latestActivityAt || new Date(s.latestActivityAt) > latestActivityAt)) {
      latestActivityAt = new Date(s.latestActivityAt);
    }
  }

  const summary = {
    totalSkills: enrichedSkills.length,
    totalEvidence: evidenceDocs.length,
    claimedOnlyCount: enrichedSkills.filter(s => s.evidenceLevel === 'CLAIMED').length,
    observedCount: enrichedSkills.filter(s => s.evidenceLevel === 'OBSERVED').length,
    demonstratedCount: enrichedSkills.filter(s => s.evidenceLevel === 'DEMONSTRATED').length,
    outdatedCount: enrichedSkills.filter(s => (s.evidenceSummary?.outdatedCount || 0) > 0).length,
    conflictedCount: enrichedSkills.filter(s => s.hasContradiction).length,
    averageConfidence: enrichedSkills.length > 0
      ? Math.round(enrichedSkills.reduce((acc, s) => acc + (s.confidenceScore || 0), 0) / enrichedSkills.length)
      : 0,
    latestActivityAt
  };

  return {
    summary,
    skills: enrichedSkills,
    projects,
    edges: {
      studentToSkill: studentToSkillEdges,
      skillToEvidence: skillToEvidenceEdges,
      skillToSkill: skillToSkillEdges,
      jobToRequirement: jobToRequirementEdges
    }
  };
}

module.exports = {
  getSkillCatalogGraph,
  normalizeSkillsBatch,
  computeRecencyFactor,
  computeSkillMetrics,
  recomputeSkill,
  reconcileSourceEvidence,
  replaceSourceTypeEvidence,
  removeSourceEvidence,
  ingestManualSkillEvidence,
  ingestAdapterPayload,
  updateEvidenceItem,
  deleteEvidenceItem,
  syncUserEvidenceGraph,
  getStudentSkillGraph
};


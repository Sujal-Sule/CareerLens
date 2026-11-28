function buildAdapterRecord({
  skillName,
  category = 'Uncategorized',
  sourceType,
  evidenceKind,
  adapter,
  sourceReference,
  sourceModel,
  title,
  description,
  strength,
  confidence,
  verificationMethod,
  verified = false,
  status = 'ACTIVE',
  contradictionNote = '',
  activityDate = new Date(),
  fingerprint,
  metadata = {}
}) {
  return {
    skillName: String(skillName || '').trim(),
    category,
    sourceType,
    evidenceKind,
    adapter,
    sourceReference: String(sourceReference || 'manual-entry'),
    sourceModel,
    title,
    description,
    strength: Math.max(0, Math.min(1, strength)),
    confidence: Math.max(0, Math.min(1, confidence)),
    verificationMethod,
    verified: Boolean(verified),
    status,
    contradictionNote,
    activityDate: activityDate ? new Date(activityDate) : new Date(),
    fingerprint: String(fingerprint),
    metadata
  };
}

function adaptResumeExtraction({ documentId, fileName, extractedData, activityDate }) {
  const refId = String(documentId);
  const items = [];
  const normalized = extractedData?.normalizedSkills || [];
  if (normalized.length > 0) {
    for (const entry of normalized) {
      const name = entry.canonical || entry.raw;
      if (!name) continue;
      items.push(
        buildAdapterRecord({
          skillName: name,
          category: entry.category || 'Technical',
          sourceType: 'RESUME',
          evidenceKind: 'CLAIMED',
          adapter: 'resume',
          sourceReference: refId,
          sourceModel: 'SourceDocument',
          title: `Resume Claim: ${fileName || 'Uploaded Resume'}`,
          description: entry.raw && entry.raw !== name
            ? `Extracted from resume as "${entry.raw}" (normalized to ${name}). Resume mention indicates a claimed skill.`
            : `Extracted from resume document (${fileName || 'resume'}). Resume mention indicates a claimed skill.`,
          strength: 0.50,
          confidence: entry.confidence || 0.80,
          verificationMethod: 'DOCUMENT_PARSE',
          verified: false,
          activityDate,
          fingerprint: `resume:${name.toLowerCase()}`,
          metadata: { rawSkill: entry.raw || name, documentName: fileName }
        })
      );
    }
  } else {
    for (const rawSkill of (extractedData?.skills || [])) {
      if (!rawSkill) continue;
      items.push(
        buildAdapterRecord({
          skillName: rawSkill,
          category: 'Technical',
          sourceType: 'RESUME',
          evidenceKind: 'CLAIMED',
          adapter: 'resume',
          sourceReference: refId,
          sourceModel: 'SourceDocument',
          title: `Resume Claim: ${fileName || 'Uploaded Resume'}`,
          description: `Extracted from resume document (${fileName || 'resume'}).`,
          strength: 0.50,
          confidence: 0.75,
          verificationMethod: 'DOCUMENT_PARSE',
          verified: false,
          activityDate,
          fingerprint: `resume:${String(rawSkill).toLowerCase()}`,
          metadata: { documentName: fileName }
        })
      );
    }
  }
  return items;
}

function adaptProject({ project, activityDate }) {
  const refId = String(project._id);
  const hasDetailedArtifact = Boolean(
    (project.description && project.description.trim().length >= 25) ||
    project.repositoryUrl ||
    project.url
  );
  const baseStrength = hasDetailedArtifact ? 0.72 : 0.62;
  const effectiveDate = activityDate || project.updatedAt || project.createdAt || new Date();

  return (project.technologies || [])
    .filter(Boolean)
    .map((tech) =>
      buildAdapterRecord({
        skillName: tech,
        category: 'Technical',
        sourceType: 'PROJECT',
        evidenceKind: 'OBSERVED',
        adapter: 'project',
        sourceReference: refId,
        sourceModel: 'Project',
        title: `Project Evidence: ${project.title}`,
        description: `Applied ${tech} in project "${project.title}"${project.repositoryUrl ? ' with linked repository' : ''}. Observed project usage is supporting practical evidence, not formal mastery.`,
        strength: baseStrength,
        confidence: hasDetailedArtifact ? 0.85 : 0.75,
        verificationMethod: 'PROJECT_ARTIFACT',
        verified: hasDetailedArtifact,
        activityDate: effectiveDate,
        fingerprint: `project:${refId}:${String(tech).toLowerCase()}`,
        metadata: {
          projectTitle: project.title,
          projectSource: project.source || 'MANUAL',
          repositoryUrl: project.repositoryUrl || project.url || ''
        }
      })
    );
}

function adaptManualSkill({
  skillName,
  category,
  description,
  strength = 0.42,
  verified = false,
  sourceReference = 'manual-self-report',
  activityDate = new Date(),
  evidenceKind = 'CLAIMED',
  sourceType = 'MANUAL'
}) {
  const cleanName = String(skillName || '').trim();
  const isObserved = evidenceKind === 'OBSERVED' || sourceType === 'PROJECT';
  const isDemonstrated = evidenceKind === 'DEMONSTRATED' || sourceType === 'ASSESSMENT' || sourceType === 'INTERVIEW';
  return buildAdapterRecord({
    skillName: cleanName,
    category: category || 'General',
    sourceType,
    evidenceKind: isDemonstrated ? 'DEMONSTRATED' : isObserved ? 'OBSERVED' : 'CLAIMED',
    adapter: 'manual',
    sourceReference,
    sourceModel: 'ManualInput',
    title: description ? `Manual Evidence: ${cleanName}` : `Self-Reported Claim: ${cleanName}`,
    description: description || `Self-reported by student (${cleanName}).`,
    strength,
    confidence: verified ? 0.85 : 0.65,
    verificationMethod: verified ? 'USER_VERIFIED' : 'SELF_ATTESTED',
    verified,
    activityDate,
    fingerprint: `manual:${sourceReference}:${Date.now()}`,
    metadata: { customEntry: true }
  });
}

function adaptGitHubObservation({ repoName, repoUrl, skillName, category, commitCount = 0, isFork = false, activityDate = new Date() }) {
  const authored = !isFork && commitCount > 0;
  const strength = authored ? Math.min(0.84, 0.64 + Math.min(commitCount, 20) * 0.01) : 0.40;
  return buildAdapterRecord({
    skillName,
    category: category || 'Technical',
    sourceType: 'GITHUB',
    evidenceKind: 'OBSERVED',
    adapter: 'github',
    sourceReference: repoUrl || repoName,
    sourceModel: 'External',
    title: `GitHub Repository: ${repoName}`,
    description: authored
      ? `Authored ${commitCount} commit(s) involving ${skillName} in ${repoName}. Repository presence is supporting activity evidence, not mastery.`
      : `Listed in repository ${repoName}${isFork ? ' (forked repository)' : ''} with no verified authored commits.`,
    strength,
    confidence: authored ? 0.86 : 0.55,
    verificationMethod: 'GITHUB_ACTIVITY',
    verified: authored,
    activityDate,
    fingerprint: `github:${repoName}:${String(skillName).toLowerCase()}`,
    metadata: { repoUrl, commitCount, isFork }
  });
}

function adaptAssessmentResult({ assessmentId, title, skillName, category, scoreRatio, activityDate = new Date() }) {
  const ratio = Math.max(0, Math.min(1, Number(scoreRatio) || 0));
  const isConflicted = ratio <= 0.35;
  return buildAdapterRecord({
    skillName,
    category: category || 'Technical',
    sourceType: 'ASSESSMENT',
    evidenceKind: 'DEMONSTRATED',
    adapter: 'assessment',
    sourceReference: String(assessmentId),
    sourceModel: 'External',
    title: `Assessment: ${title || skillName}`,
    description: `Demonstrated ${Math.round(ratio * 100)}% assessment performance for ${skillName}.`,
    strength: ratio,
    confidence: 0.95,
    verificationMethod: 'ASSESSMENT_RUBRIC',
    verified: ratio >= 0.5,
    status: isConflicted ? 'CONFLICTED' : 'ACTIVE',
    contradictionNote: isConflicted ? `Assessment score (${Math.round(ratio * 100)}%) indicates weak mastery relative to prior claims.` : '',
    activityDate,
    fingerprint: `assessment:${assessmentId}:${String(skillName).toLowerCase()}`,
    metadata: { scoreRatio: ratio }
  });
}

function adaptInterviewResult({ sessionId, title, skillName, category, evaluationScore, activityDate = new Date() }) {
  const ratio = Math.max(0, Math.min(1, Number(evaluationScore) || 0));
  return buildAdapterRecord({
    skillName,
    category: category || 'Technical',
    sourceType: 'INTERVIEW',
    evidenceKind: 'DEMONSTRATED',
    adapter: 'interview',
    sourceReference: String(sessionId),
    sourceModel: 'External',
    title: `AI Interview Practice: ${title || skillName}`,
    description: `Evaluated explanation for ${skillName} (${Math.round(ratio * 100)}% rubric rating).`,
    strength: Math.min(0.88, ratio),
    confidence: 0.85,
    verificationMethod: 'INTERVIEW_EVAL',
    verified: ratio >= 0.6,
    status: ratio <= 0.35 ? 'CONFLICTED' : 'ACTIVE',
    contradictionNote: ratio <= 0.35 ? `Interview explanation scored low (${Math.round(ratio * 100)}%).` : '',
    activityDate,
    fingerprint: `interview:${sessionId}:${String(skillName).toLowerCase()}`,
    metadata: { evaluationScore: ratio }
  });
}

module.exports = {
  adaptResumeExtraction,
  adaptProject,
  adaptManualSkill,
  adaptGitHubObservation,
  adaptAssessmentResult,
  adaptInterviewResult
};


const axios = require('axios');
const InterviewSession = require('../models/InterviewSession');
const StudentProfile = require('../models/StudentProfile');
const Project = require('../models/Project');
const Skill = require('../models/Skill');
const Opportunity = require('../models/Opportunity');
const MatchResult = require('../models/MatchResult');
const ReadinessResult = require('../models/ReadinessResult');
const { ingestAdapterPayload } = require('./evidenceGraphService');
const { refreshReadinessIfInitialized } = require('./readinessService');
const eventBus = require('./eventBus');
const { mlUrl, mlHeaders } = require('../config/ml');
const { traceAiOperation } = require('../instrumentation');
const { promoteSavedOpportunityToPreparing } = require('./opportunityTransitionHelper');

function serializeSession(session) {
  const obj = session.toObject ? session.toObject() : { ...session };
  const turns = obj.turns || [];
  const answeredCount = turns.filter((t) => Boolean(t.answeredAt)).length;
  const activeTurn = obj.status === 'IN_PROGRESS'
    ? turns.find((t) => !t.answeredAt) || null
    : null;

  return {
    _id: obj._id,
    title: obj.title,
    targetType: obj.targetType,
    targetKey: obj.targetKey,
    targetRole: obj.targetRole,
    jobTitle: obj.jobTitle,
    company: obj.company,
    mode: obj.mode || 'TEXT',
    voiceName: obj.voiceName || 'Aoede',
    languageMode: obj.languageMode || 'MULTILINGUAL',
    liveModel: obj.liveModel || 'models/gemini-3.8-live',
    contextSnapshot: obj.contextSnapshot || { projectsUsed: [], gapsTargeted: [], strongSkillsUsed: [] },
    status: obj.status,
    maxTurns: obj.maxTurns,
    answeredCount,
    overallScore: obj.overallScore,
    skillBreakdown: obj.skillBreakdown || [],
    recommendedPreparation: obj.recommendedPreparation || [],
    evidenceWritten: Boolean(obj.evidenceWritten),
    startedAt: obj.startedAt,
    completedAt: obj.completedAt,
    createdAt: obj.createdAt,
    activeTurn,
    turns
  };
}

async function gatherStudentInterviewContext(userId, { targetType = 'GENERAL', targetKey = '', targetRole = '' } = {}) {
  const [profile, projects, skills] = await Promise.all([
    StudentProfile.findOne({ user: userId }).lean(),
    Project.find({ user: userId }).sort({ updatedAt: -1 }).limit(8).lean(),
    Skill.find({ user: userId }).sort({ confidence: -1 }).lean()
  ]);

  let resolvedRole = targetRole || (profile?.targetRoles?.[0]) || profile?.headline || 'Full-Stack Developer';
  let jobTitle = '';
  let company = '';
  const gapsSet = new Set();

  if (targetType === 'OPPORTUNITY' && targetKey) {
    const [opp, match] = await Promise.all([
      Opportunity.findOne({ _id: targetKey, user: userId }).lean(),
      MatchResult.findOne({ user: userId, opportunity: targetKey }).lean()
    ]);
    if (opp) {
      jobTitle = opp.title || '';
      company = opp.company || '';
      resolvedRole = jobTitle || resolvedRole;
    }
    if (match) {
      for (const g of match.prioritizedGaps || match.missingGaps || []) {
        if (g.requiredSkill) gapsSet.add(g.requiredSkill);
      }
      for (const w of match.weakAreas || []) {
        if (w.requiredSkill) gapsSet.add(w.requiredSkill);
      }
    } else if (opp?.skills) {
      for (const s of opp.skills.slice(0, 5)) gapsSet.add(s);
    }
  } else if (targetType === 'ROLE' && targetKey) {
    const readiness = await ReadinessResult.findOne({ user: userId, targetKey }).sort({ updatedAt: -1 }).lean();
    if (readiness) {
      resolvedRole = readiness.targetLabel || targetKey;
      for (const step of readiness.roadmap || []) {
        if (step.status !== 'COMPLETED' && step.skillName) gapsSet.add(step.skillName);
      }
    }
  }

  for (const sk of skills) {
    if ((sk.confidence || 0) < 0.72) {
      gapsSet.add(sk.canonicalName || sk.name);
    }
  }

  const strongSkills = skills
    .filter((s) => (s.confidence || 0) >= 0.72)
    .map((s) => s.canonicalName || s.name);

  const studentProjects = projects.map((p) => ({
    title: p.title,
    technologies: p.technologies || [],
    description: (p.description || '').slice(0, 260)
  }));

  const studentSkills = skills.map((s) => s.canonicalName || s.name).filter(Boolean);
  const gaps = Array.from(gapsSet).slice(0, 6);

  return {
    targetRole: resolvedRole,
    jobTitle,
    company,
    studentProjects,
    studentSkills,
    strongSkills,
    gaps
  };
}

function fallbackNextTurn(ctx, turnHistory) {
  const turnIndex = turnHistory.length + 1;
  const proj = ctx.studentProjects[0];
  if (turnIndex === 1 && proj) {
    return {
      turnIndex,
      turnType: 'PROJECT_DEEP_DIVE',
      focusSkill: proj.technologies?.[0] || ctx.targetRole,
      projectTitle: proj.title,
      prompt: `Tell me about "${proj.title}". What technical problem did it solve, and what key architectural trade-off did you make?`,
      criteriaFocus: ['Technical Depth', 'Project Evidence Grounding', 'Trade-offs']
    };
  }
  const gapSkill = ctx.gaps[(turnIndex - 1) % Math.max(1, ctx.gaps.length)] || ctx.studentSkills[0] || ctx.targetRole;
  return {
    turnIndex,
    turnType: 'GAP_PROBE',
    focusSkill: gapSkill,
    projectTitle: '',
    prompt: `For ${ctx.jobTitle || ctx.targetRole}, how would you implement, test, and troubleshoot a production workflow using ${gapSkill}?`,
    criteriaFocus: ['Technical Depth', 'Error Handling', 'Clarity']
  };
}

function fallbackEvaluateAnswer(turn, answerText) {
  const words = String(answerText || '').trim().split(/\s+/).filter(Boolean);
  const ratio = words.length >= 35 ? 0.8 : words.length >= 18 ? 0.6 : 0.3;
  const score = Math.round(ratio * 100);
  return {
    evaluationScore: ratio,
    criteriaScores: {
      technicalDepth: score,
      evidenceGrounding: score,
      tradeoffsAndEdgeCases: Math.max(20, score - 10),
      clarityAndStructure: score
    },
    strengths: ratio >= 0.6 ? ['Clear response with relevant technical context.'] : [],
    improvementAreas: ratio < 0.7 ? ['Add specific implementation details, alternatives rejected, and failure modes.'] : [],
    actionableFeedback: ratio >= 0.6 ? 'Good practice response; quantify impact and edge-case handling to sharpen further.' : 'Expand with concrete examples from your projects and error-handling details.',
    detectedTopics: [],
    practiceCaveat: 'AI practice rubric score reflects communication & reasoning signals; it does not replace live technical verification.'
  };
}

async function fetchNextTurnRemote(ctx, turnHistory, { userId, sessionId, languageMode = 'MULTILINGUAL' } = {}) {
  try {
    return await traceAiOperation(
      {
        name: 'api.interviews.next_turn',
        feature: 'interview',
        userId: userId ? String(userId) : undefined,
        sessionId: sessionId ? String(sessionId) : undefined,
        input: {
          targetRole: ctx.targetRole,
          turnHistoryCount: (turnHistory || []).length,
          languageMode
        }
      },
      async (span) => {
        const res = await axios.post(
          mlUrl('/interviews/next-turn'),
          {
            target_role: ctx.targetRole,
            job_title: ctx.jobTitle,
            company: ctx.company,
            gaps: ctx.gaps,
            student_projects: ctx.studentProjects,
            student_skills: ctx.studentSkills,
            turn_history: turnHistory,
            language_mode: languageMode
          },
          { timeout: 5000, headers: mlHeaders(userId, sessionId) }
        );
        span.update({
          output: {
            turnIndex: res.data?.turnIndex,
            turnType: res.data?.turnType,
            focusSkill: res.data?.focusSkill
          }
        });
        return res.data;
      }
    );
  } catch {
    return fallbackNextTurn(ctx, turnHistory);
  }
}

async function evaluateTurnRemote(turn, answerText, projectContext, { userId, sessionId, languageMode = 'MULTILINGUAL' } = {}) {
  try {
    return await traceAiOperation(
      {
        name: 'api.interviews.evaluate_answer',
        feature: 'interview',
        userId: userId ? String(userId) : undefined,
        sessionId: sessionId ? String(sessionId) : undefined,
        input: {
          turnIndex: turn?.turnIndex,
          focusSkill: turn?.focusSkill,
          answerLength: String(answerText || '').length,
          languageMode
        }
      },
      async (span) => {
        const res = await axios.post(
          mlUrl('/interviews/evaluate-answer'),
          {
            turn,
            answer_text: answerText,
            project_context: projectContext || null,
            language_mode: languageMode
          },
          { timeout: 5000, headers: mlHeaders(userId, sessionId) }
        );
        span.update({
          output: {
            evaluationScore: res.data?.evaluationScore
          }
        });
        return res.data;
      }
    );
  } catch {
    return fallbackEvaluateAnswer(turn, answerText);
  }
}

async function getInterviewContextPreview(userId, { targetType = 'GENERAL', targetKey = '', targetRole = '' } = {}) {
  const ctx = await gatherStudentInterviewContext(userId, { targetType, targetKey, targetRole });
  const [opportunities, readiness] = await Promise.all([
    Opportunity.find({ user: userId, archived: { $ne: true } })
      .sort({ createdAt: -1 })
      .limit(15)
      .select('title company matchScore')
      .lean(),
    ReadinessResult.find({ user: userId })
      .sort({ updatedAt: -1 })
      .limit(8)
      .select('targetType targetKey targetLabel overallScore')
      .lean()
  ]);

  return {
    context: ctx,
    opportunities,
    readinessTargets: readiness
  };
}

async function startInterviewSession(userId, {
  targetType = 'GENERAL',
  targetKey = '',
  targetRole = '',
  maxTurns = 5,
  mode = 'VOICE',
  voiceName = 'Aoede',
  languageMode = 'MULTILINGUAL',
  liveModel = 'models/gemini-3.8-live'
} = {}) {
  const resolvedLang = ['MULTILINGUAL', 'ENGLISH', 'HINDI'].includes(languageMode) ? languageMode : 'MULTILINGUAL';
  const ctx = await gatherStudentInterviewContext(userId, { targetType, targetKey, targetRole });
  const clampedTurns = Math.max(2, Math.min(8, Number(maxTurns) || 5));

  const firstTurn = await fetchNextTurnRemote(ctx, [], { userId, languageMode: resolvedLang });
  const sessionTitle = ctx.jobTitle
    ? `Interview Prep: ${ctx.jobTitle}${ctx.company ? ` (${ctx.company})` : ''}`
    : `Interview Prep: ${ctx.targetRole}`;

  const session = await InterviewSession.create({
    user: userId,
    title: sessionTitle,
    targetType,
    targetKey: String(targetKey || ''),
    targetRole: ctx.targetRole,
    jobTitle: ctx.jobTitle,
    company: ctx.company,
    mode: mode === 'TEXT' ? 'TEXT' : 'VOICE',
    voiceName: String(voiceName || 'Aoede'),
    languageMode: resolvedLang,
    liveModel: String(liveModel || 'models/gemini-3.8-live'),
    contextSnapshot: {
      projectsUsed: ctx.studentProjects.map((p) => p.title),
      gapsTargeted: ctx.gaps,
      strongSkillsUsed: ctx.strongSkills.slice(0, 6)
    },
    status: 'IN_PROGRESS',
    maxTurns: clampedTurns,
    turns: [firstTurn],
    startedAt: new Date()
  });

  await promoteSavedOpportunityToPreparing(userId, {
    targetType,
    targetKey,
    triggerLabel: 'interview/assessment'
  });

  return serializeSession(session);
}

function buildInterviewSummary(turns = []) {
  const answered = turns.filter((t) => Boolean(t.answeredAt));
  const bySkill = new Map();

  for (const t of answered) {
    const sk = t.focusSkill || 'General Engineering';
    if (!bySkill.has(sk)) {
      bySkill.set(sk, { skillName: sk, scores: [], strengths: new Set(), improvements: new Set() });
    }
    const b = bySkill.get(sk);
    b.scores.push(t.evaluation?.evaluationScore ?? 0);
    for (const s of t.evaluation?.strengths || []) b.strengths.add(s);
    for (const i of t.evaluation?.improvementAreas || []) b.improvements.add(i);
  }

  const skillBreakdown = Array.from(bySkill.values()).map((b) => ({
    skillName: b.skillName,
    turnsCount: b.scores.length,
    averageScore: Math.round((b.scores.reduce((a, c) => a + c, 0) / b.scores.length) * 100) / 100,
    strengths: Array.from(b.strengths),
    improvementAreas: Array.from(b.improvements)
  }));

  const recs = new Set();
  for (const sb of skillBreakdown) {
    if (sb.averageScore < 0.68) {
      recs.add(`Practice explaining concrete implementation & trade-offs for ${sb.skillName} (scored ${Math.round(sb.averageScore * 100)}%).`);
    }
    for (const imp of sb.improvementAreas.slice(0, 2)) {
      recs.add(imp);
    }
  }
  if (recs.size === 0) {
    recs.add('Take an adaptive skill assessment or target a harder system-design scenario next.');
  }

  return {
    skillBreakdown,
    recommendedPreparation: Array.from(recs).slice(0, 5)
  };
}

async function finalizeInterviewSession(userId, session) {
  session.status = 'COMPLETED';
  session.completedAt = new Date();

  const { skillBreakdown, recommendedPreparation } = buildInterviewSummary(session.turns);
  session.skillBreakdown = skillBreakdown;
  session.recommendedPreparation = recommendedPreparation;

  if (!session.evidenceWritten) {
    for (const sb of skillBreakdown) {
      if (!sb.skillName) continue;
      try {
        await ingestAdapterPayload(userId, 'interview', {
          sessionId: String(session._id),
          title: session.title,
          skillName: sb.skillName,
          evaluationScore: sb.averageScore,
          activityDate: session.completedAt
        });
      } catch {}
    }
    session.evidenceWritten = true;
  }

  await session.save();

  try {
    await MatchResult.updateMany({ user: userId }, { $set: { isStale: true } });
  } catch {}
  await refreshReadinessIfInitialized(userId, { triggerReason: 'INTERVIEW_COMPLETED' });

  eventBus.emitEvidenceUpdated(userId, {
    source: 'INTERVIEW',
    sessionId: String(session._id),
    skills: skillBreakdown.map((s) => s.skillName)
  });

  eventBus.emitInterviewCompleted(userId, {
    sessionId: String(session._id),
    title: session.title,
    overallScore: session.overallScore
  });

  await eventBus.notifyUser(userId, {
    type: 'PROCESSING_COMPLETE',
    category: 'READINESS',
    title: `AI Interview Completed (${session.overallScore}%)`,
    message: `${session.title} added practice evidence for ${skillBreakdown.length} skill(s) and updated preparation guidance.`,
    actionUrl: `/interviews?session=${session._id}`,
    metadata: { sessionId: String(session._id), overallScore: session.overallScore },
    dedupKey: `interview_done_${session._id}`
  });

  return session;
}

async function submitInterviewTurn(userId, sessionId, { turnIndex, answerText = '', finishEarly = false } = {}) {
  const session = await InterviewSession.findOne({ _id: sessionId, user: userId });
  if (!session) throw new Error('Interview session not found.');
  if (session.status !== 'IN_PROGRESS') {
    throw new Error('This interview session is already finished.');
  }

  const targetTurn = session.turns.find((t) => t.turnIndex === Number(turnIndex) && !t.answeredAt)
    || session.turns.find((t) => !t.answeredAt);

  if (!targetTurn) {
    throw new Error('No active turn awaiting response.');
  }

  const ctx = await gatherStudentInterviewContext(userId, {
    targetType: session.targetType,
    targetKey: session.targetKey,
    targetRole: session.targetRole
  });

  const matchingProj = ctx.studentProjects.find((p) => p.title === targetTurn.projectTitle) || null;
  const evalResult = await evaluateTurnRemote(targetTurn.toObject(), answerText, matchingProj, {
    userId,
    sessionId: session._id,
    languageMode: session.languageMode || 'MULTILINGUAL'
  });

  targetTurn.userAnswer = String(answerText || '').trim();
  targetTurn.answeredAt = new Date();
  targetTurn.evaluation = evalResult;

  const answered = session.turns.filter((t) => Boolean(t.answeredAt));
  const avg = answered.length > 0
    ? answered.reduce((acc, t) => acc + (t.evaluation?.evaluationScore ?? 0), 0) / answered.length
    : 0;
  session.overallScore = Math.round(avg * 100);

  const shouldComplete = finishEarly || answered.length >= session.maxTurns;

  if (shouldComplete) {
    await finalizeInterviewSession(userId, session);
  } else {
    const historyPayload = answered.map((t) => ({
      turnIndex: t.turnIndex,
      turnType: t.turnType,
      focusSkill: t.focusSkill,
      projectTitle: t.projectTitle,
      userAnswer: t.userAnswer,
      evaluation: t.evaluation
    }));
    const nextTurn = await fetchNextTurnRemote(ctx, historyPayload, {
      userId,
      sessionId: session._id,
      languageMode: session.languageMode || 'MULTILINGUAL'
    });
    session.turns.push(nextTurn);
    const { skillBreakdown } = buildInterviewSummary(session.turns);
    session.skillBreakdown = skillBreakdown;
    await session.save();
  }

  return {
    lastEvaluation: evalResult,
    session: serializeSession(session)
  };
}

async function listInterviewSessions(userId) {
  const sessions = await InterviewSession.find({ user: userId })
    .sort({ createdAt: -1 })
    .limit(20);
  return sessions.map(serializeSession);
}

async function getInterviewSession(userId, sessionId) {
  const session = await InterviewSession.findOne({ _id: sessionId, user: userId });
  if (!session) return null;
  return serializeSession(session);
}

async function abandonInterviewSession(userId, sessionId) {
  const session = await InterviewSession.findOne({ _id: sessionId, user: userId });
  if (!session) throw new Error('Interview session not found.');
  if (session.status === 'COMPLETED') {
    throw new Error('Completed sessions cannot be abandoned.');
  }
  session.status = 'ABANDONED';
  await session.save();
  return serializeSession(session);
}

async function completeVoiceSession(userId, sessionId, exchanges = []) {
  const session = await InterviewSession.findOne({ _id: sessionId, user: userId });
  if (!session) throw new Error('Interview session not found.');
  if (session.status === 'COMPLETED') {
    return { session: serializeSession(session) };
  }

  const cleanExchanges = (Array.isArray(exchanges) ? exchanges : [])
    .filter((ex) => String(ex?.userAnswer || '').trim().length > 0);

  if (cleanExchanges.length === 0) {
    session.status = 'ABANDONED';
    await session.save();
    return { session: serializeSession(session) };
  }

  const ctx = await gatherStudentInterviewContext(userId, {
    targetType: session.targetType,
    targetKey: session.targetKey,
    targetRole: session.targetRole
  });

  const evaluatedTurns = [];
  for (let idx = 0; idx < cleanExchanges.length; idx++) {
    const ex = cleanExchanges[idx];
    const promptText = String(ex.prompt || session.turns[idx]?.prompt || `Question ${idx + 1}`).trim();
    const matchedProj = ctx.studentProjects.find(
      (p) => promptText.toLowerCase().includes(String(p.title || '').toLowerCase())
    ) || ctx.studentProjects[0] || null;
    const focusSkill =
      ex.focusSkill ||
      ctx.gaps.find((g) => promptText.toLowerCase().includes(g.toLowerCase())) ||
      ctx.studentSkills.find((s) => promptText.toLowerCase().includes(s.toLowerCase())) ||
      session.turns[idx]?.focusSkill ||
      ctx.targetRole;

    const turnSeed = {
      turnIndex: idx + 1,
      turnType: idx === 0 ? 'PROJECT_DEEP_DIVE' : 'FOLLOW_UP',
      focusSkill,
      projectTitle: matchedProj?.title || '',
      prompt: promptText,
      criteriaFocus: ['Technical Depth', 'Evidence Grounding', 'Trade-offs & Edge Cases', 'Clarity & Structure']
    };

    const evalResult = await evaluateTurnRemote(turnSeed, String(ex.userAnswer), matchedProj, {
      userId,
      sessionId: session._id,
      languageMode: session.languageMode || 'MULTILINGUAL'
    });
    evaluatedTurns.push({
      ...turnSeed,
      userAnswer: String(ex.userAnswer).trim(),
      answeredAt: new Date(),
      evaluation: evalResult
    });
  }

  session.turns = evaluatedTurns;
  const avg =
    evaluatedTurns.reduce((acc, t) => acc + (t.evaluation?.evaluationScore ?? 0), 0) /
    evaluatedTurns.length;
  session.overallScore = Math.round(avg * 100);

  await finalizeInterviewSession(userId, session);
  return { session: serializeSession(session) };
}

module.exports = {
  gatherStudentInterviewContext,
  getInterviewContextPreview,
  startInterviewSession,
  submitInterviewTurn,
  completeVoiceSession,
  listInterviewSessions,
  getInterviewSession,
  abandonInterviewSession
};

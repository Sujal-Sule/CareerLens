const axios = require('axios');
const AssessmentSession = require('../models/AssessmentSession');
const Skill = require('../models/Skill');
const Evidence = require('../models/Evidence');
const Opportunity = require('../models/Opportunity');
const MatchResult = require('../models/MatchResult');
const ReadinessResult = require('../models/ReadinessResult');
const { ingestAdapterPayload } = require('./evidenceGraphService');
const { refreshReadinessIfInitialized } = require('./readinessService');
const eventBus = require('./eventBus');
const { mlUrl, mlHeaders } = require('../config/ml');
const { traceAiOperation } = require('../instrumentation');
const { promoteSavedOpportunityToPreparing } = require('./opportunityTransitionHelper');

function sanitizeQuestionForClient(q) {
  if (!q) return null;
  const obj = q.toObject ? q.toObject() : { ...q };
  const isAnswered = Boolean(obj.answeredAt);
  return {
    questionId: obj.questionId,
    skill: obj.skill,
    difficulty: obj.difficulty,
    taskType: obj.taskType,
    prompt: obj.prompt,
    codeSnippet: obj.codeSnippet || '',
    options: obj.options || [],
    rubricSummary: obj.rubricSummary || '',
    userAnswer: obj.userAnswer || '',
    selectedOptionIndex: obj.selectedOptionIndex,
    answeredAt: obj.answeredAt || null,
    evaluation: isAnswered ? obj.evaluation : null,
    ...(isAnswered ? { explanation: obj.explanation || '', correctIndex: obj.correctIndex } : {})
  };
}

function serializeSession(session) {
  const obj = session.toObject ? session.toObject() : { ...session };
  const questions = (obj.questions || []).map(sanitizeQuestionForClient);
  const answeredCount = questions.filter((q) => Boolean(q.answeredAt)).length;
  const activeQuestion = obj.status === 'IN_PROGRESS'
    ? questions.find((q) => !q.answeredAt) || null
    : null;

  return {
    _id: obj._id,
    title: obj.title,
    targetType: obj.targetType,
    targetKey: obj.targetKey,
    targetSkills: obj.targetSkills || [],
    status: obj.status,
    maxQuestions: obj.maxQuestions,
    answeredCount,
    currentDifficulty: obj.currentDifficulty,
    overallScore: obj.overallScore,
    skillBreakdown: obj.skillBreakdown || [],
    evidenceWritten: Boolean(obj.evidenceWritten),
    startedAt: obj.startedAt,
    completedAt: obj.completedAt,
    createdAt: obj.createdAt,
    activeQuestion,
    questions
  };
}

function fallbackNextQuestion(targetSkills, answeredHistory, currentDifficulty = 'MEDIUM') {
  const asked = new Set(answeredHistory.map((h) => h.questionId));
  const clean = targetSkills.length > 0 ? targetSkills : ['JavaScript', 'React', 'Node.js'];
  const skill = clean[answeredHistory.length % clean.length];
  const seq = answeredHistory.length + 1;
  const questionId = `fallback-${skill.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${seq}`;
  if (asked.has(questionId)) {
    return {
      questionId: `${questionId}-${Date.now()}`,
      skill,
      difficulty: currentDifficulty,
      adaptedDifficulty: currentDifficulty,
      taskType: 'SHORT_EXPLANATION',
      prompt: `Explain a practical problem you solved using ${skill}, including one trade-off and how you tested correctness.`,
      expectedKeywords: [[skill.toLowerCase(), 'use', 'build'], ['trade', 'because', 'error'], ['test', 'verify']],
      minWords: 12,
      rubricSummary: `Evaluates applied understanding and verification for ${skill}.`,
      explanation: `Strong explanations identify the problem context, why a technical choice was made, and how it was tested.`
    };
  }
  return {
    questionId,
    skill,
    difficulty: currentDifficulty,
    adaptedDifficulty: currentDifficulty,
    taskType: 'MCQ',
    prompt: `Which practice provides the strongest demonstrated evidence for ${skill} in production systems?`,
    options: [
      `Building and testing real functionality in ${skill} with edge-case handling and verifiable output`,
      `Listing ${skill} in a resume header without supporting projects`,
      `Forking a repository that includes ${skill} without making commits`,
      `Reading documentation once without writing code`
    ],
    correctIndex: 0,
    rubricSummary: `Identifies demonstrated implementation evidence over unverified claims.`,
    explanation: `Demonstrated competency requires active implementation and verification rather than passive mentions.`
  };
}

function fallbackEvaluateResponse(question, selectedOptionIndex, answerText) {
  if (question.taskType === 'MCQ' || question.taskType === 'CODE_TRACE') {
    const isCorrect = Number(selectedOptionIndex) === Number(question.correctIndex ?? 0);
    return {
      scoreRatio: isCorrect ? 1 : 0,
      isCorrect,
      earnedPoints: isCorrect ? 10 : 0,
      maxPoints: 10,
      feedback: isCorrect ? `Correct! ${question.explanation || ''}` : `Incorrect. ${question.explanation || ''}`,
      strengthsMatched: isCorrect ? [question.rubricSummary || 'Concept matched'] : [],
      missingConcepts: isCorrect ? [] : [question.rubricSummary || 'Core concept'],
      evaluationUncertainty: 0.05,
      uncertaintyNote: 'Objective choice rubric (low evaluation uncertainty).'
    };
  }
  const words = String(answerText || '').trim().split(/\s+/).filter(Boolean);
  const ratio = words.length >= 18 ? 0.8 : words.length >= 10 ? 0.55 : 0.2;
  return {
    scoreRatio: ratio,
    isCorrect: ratio >= 0.6,
    earnedPoints: Math.round(ratio * 100) / 10,
    maxPoints: 10,
    feedback: ratio >= 0.6 ? 'Good explanation covering key points.' : 'Explanation is brief; expand with technical specifics.',
    strengthsMatched: ratio >= 0.6 ? ['Explanation depth'] : [],
    missingConcepts: ratio < 0.6 ? ['Technical specifics and verification steps'] : [],
    evaluationUncertainty: 0.3,
    uncertaintyNote: 'Automated text heuristic fallback.'
  };
}

async function fetchAdaptiveQuestion(targetSkills, answeredHistory, currentDifficulty, { userId, sessionId } = {}) {
  try {
    return await traceAiOperation(
      {
        name: 'api.assessments.next_question',
        feature: 'assessment',
        userId: userId ? String(userId) : undefined,
        sessionId: sessionId ? String(sessionId) : undefined,
        input: {
          targetSkillsCount: (targetSkills || []).length,
          historyLength: (answeredHistory || []).length,
          currentDifficulty
        }
      },
      async (span) => {
        const res = await axios.post(
          mlUrl('/assessments/next-question'),
          {
            target_skills: targetSkills,
            answered_history: answeredHistory,
            current_difficulty: currentDifficulty
          },
          { timeout: 5000, headers: mlHeaders(userId, sessionId) }
        );
        span.update({
          output: {
            questionId: res.data?.questionId,
            skill: res.data?.skill,
            adaptedDifficulty: res.data?.adaptedDifficulty
          }
        });
        return res.data;
      }
    );
  } catch {
    return fallbackNextQuestion(targetSkills, answeredHistory, currentDifficulty);
  }
}

async function evaluateAnswerRemote(question, selectedOptionIndex, answerText, { userId, sessionId } = {}) {
  try {
    return await traceAiOperation(
      {
        name: 'api.assessments.evaluate_answer',
        feature: 'assessment',
        userId: userId ? String(userId) : undefined,
        sessionId: sessionId ? String(sessionId) : undefined,
        input: {
          questionId: question?.questionId,
          skill: question?.skill,
          taskType: question?.taskType
        }
      },
      async (span) => {
        const res = await axios.post(
          mlUrl('/assessments/evaluate-answer'),
          {
            question,
            selected_option_index: selectedOptionIndex,
            answer_text: answerText
          },
          { timeout: 5000, headers: mlHeaders(userId, sessionId) }
        );
        span.update({
          output: {
            scoreRatio: res.data?.scoreRatio,
            isCorrect: res.data?.isCorrect
          }
        });
        return res.data;
      }
    );
  } catch {
    return fallbackEvaluateResponse(question, selectedOptionIndex, answerText);
  }
}

async function getAssessmentRecommendations(userId, { targetType = '', targetKey = '' } = {}) {
  const recommendedMap = new Map();

  const pushRec = (skillName, reason, priorConfidence = 0.4) => {
    const clean = String(skillName || '').trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (!recommendedMap.has(key)) {
      recommendedMap.set(key, { skillName: clean, reason, priorConfidence });
    }
  };

  if (targetType === 'OPPORTUNITY' && targetKey) {
    const match = await MatchResult.findOne({ user: userId, opportunity: targetKey }).lean();
    if (match) {
      for (const g of match.prioritizedGaps || match.missingGaps || []) {
        pushRec(g.requiredSkill, 'JOB_GAP', 0.25);
      }
      for (const w of match.weakAreas || []) {
        pushRec(w.requiredSkill, 'WEAK_JOB_EVIDENCE', w.score || 0.45);
      }
    } else {
      const opp = await Opportunity.findOne({ _id: targetKey, user: userId }).lean();
      for (const sk of opp?.skills || []) {
        pushRec(sk, 'JOB_REQUIREMENT', 0.5);
      }
    }
  } else if (targetType === 'ROLE' && targetKey) {
    const readiness = await ReadinessResult.findOne({ user: userId, targetKey }).sort({ updatedAt: -1 }).lean();
    for (const step of readiness?.roadmap || []) {
      if (step.status !== 'DONE' && step.skillName) {
        pushRec(step.skillName, 'ROADMAP_GAP', 0.4);
      }
    }
  }

  const [skills, evidences] = await Promise.all([
    Skill.find({ user: userId }).lean(),
    Evidence.find({ user: userId, status: { $ne: 'ARCHIVED' } }).lean()
  ]);

  const evidenceBySkill = new Map();
  for (const ev of evidences) {
    const k = String(ev.skill);
    if (!evidenceBySkill.has(k)) evidenceBySkill.set(k, []);
    evidenceBySkill.get(k).push(ev);
  }

  for (const sk of skills) {
    const evs = evidenceBySkill.get(String(sk._id)) || [];
    const hasDemonstrated = evs.some((e) => e.evidenceKind === 'DEMONSTRATED' && e.verified);
    const hasConflicted = evs.some((e) => e.status === 'CONFLICTED');
    const conf = typeof sk.confidence === 'number' ? sk.confidence : 0.5;

    if (hasConflicted) {
      pushRec(sk.canonicalName || sk.name, 'CONFLICTED_EVIDENCE', conf);
    } else if (!hasDemonstrated && conf < 0.78) {
      pushRec(sk.canonicalName || sk.name, 'CLAIMED_OR_SPARSE', conf);
    }
  }

  if (recommendedMap.size === 0) {
    for (const fallbackSkill of ['React', 'JavaScript', 'Node.js', 'MongoDB', 'PostgreSQL']) {
      pushRec(fallbackSkill, 'CORE_PRACTICE', 0.5);
    }
  }

  return Array.from(recommendedMap.values()).slice(0, 12);
}

async function startAssessmentSession(userId, { title = '', targetType = 'SKILLS', targetKey = '', skills = [], maxQuestions = 6 } = {}) {
  let resolvedSkills = (Array.isArray(skills) ? skills : [])
    .map((s) => (typeof s === 'string' ? { skillName: s.trim(), reason: 'USER_SELECTED', priorConfidence: 0.5 } : s))
    .filter((s) => s && s.skillName);

  if (resolvedSkills.length === 0) {
    resolvedSkills = await getAssessmentRecommendations(userId, { targetType, targetKey });
  }

  resolvedSkills = resolvedSkills.slice(0, 6);
  const skillNames = resolvedSkills.map((s) => s.skillName);
  const clampedMax = Math.max(2, Math.min(12, Number(maxQuestions) || 6));

  const firstQuestion = await fetchAdaptiveQuestion(skillNames, [], 'MEDIUM', { userId });

  const computedTitle = title.trim() || `Adaptive Check: ${skillNames.slice(0, 3).join(', ')}${skillNames.length > 3 ? '…' : ''}`;

  const session = await AssessmentSession.create({
    user: userId,
    title: computedTitle,
    targetType,
    targetKey: String(targetKey || ''),
    targetSkills: resolvedSkills,
    status: 'IN_PROGRESS',
    maxQuestions: clampedMax,
    currentDifficulty: firstQuestion.adaptedDifficulty || firstQuestion.difficulty || 'MEDIUM',
    questions: [{
      questionId: firstQuestion.questionId,
      skill: firstQuestion.skill,
      difficulty: firstQuestion.difficulty,
      taskType: firstQuestion.taskType,
      prompt: firstQuestion.prompt,
      codeSnippet: firstQuestion.codeSnippet || '',
      options: firstQuestion.options || [],
      correctIndex: firstQuestion.correctIndex,
      expectedKeywords: firstQuestion.expectedKeywords || [],
      minWords: firstQuestion.minWords || 12,
      rubricSummary: firstQuestion.rubricSummary || '',
      explanation: firstQuestion.explanation || ''
    }],
    startedAt: new Date()
  });

  await promoteSavedOpportunityToPreparing(userId, {
    targetType,
    targetKey,
    triggerLabel: 'interview/assessment'
  });

  return serializeSession(session);
}

function buildSkillBreakdown(questions = []) {
  const bySkill = new Map();
  for (const q of questions) {
    if (!q.answeredAt) continue;
    if (!bySkill.has(q.skill)) {
      bySkill.set(q.skill, {
        skillName: q.skill,
        scores: [],
        uncertainties: [],
        strengths: new Set(),
        weakAreas: new Set()
      });
    }
    const bucket = bySkill.get(q.skill);
    const ratio = q.evaluation?.scoreRatio ?? 0;
    bucket.scores.push(ratio);
    bucket.uncertainties.push(q.evaluation?.evaluationUncertainty ?? 0.1);
    for (const s of q.evaluation?.strengthsMatched || []) bucket.strengths.add(s);
    for (const w of q.evaluation?.missingConcepts || []) bucket.weakAreas.add(w);
  }

  return Array.from(bySkill.values()).map((b) => {
    const avg = b.scores.reduce((a, c) => a + c, 0) / b.scores.length;
    const avgUnc = b.uncertainties.reduce((a, c) => a + c, 0) / b.uncertainties.length;
    return {
      skillName: b.skillName,
      questionsCount: b.scores.length,
      averageScoreRatio: Math.round(avg * 100) / 100,
      avgUncertainty: Math.round(avgUnc * 100) / 100,
      demonstratedStrengths: Array.from(b.strengths),
      weakAreas: Array.from(b.weakAreas)
    };
  });
}

async function submitAssessmentAnswer(userId, sessionId, { questionId, selectedOptionIndex = null, answerText = '' } = {}) {
  const session = await AssessmentSession.findOne({ _id: sessionId, user: userId });
  if (!session) throw new Error('Assessment session not found.');
  if (session.status !== 'IN_PROGRESS') {
    throw new Error('This assessment session is already finished.');
  }

  const targetQ = session.questions.find((q) => q.questionId === questionId && !q.answeredAt)
    || session.questions.find((q) => !q.answeredAt);

  if (!targetQ) {
    throw new Error('No pending question found in this session.');
  }

  const evalResult = await evaluateAnswerRemote(targetQ.toObject(), selectedOptionIndex, answerText, {
    userId,
    sessionId: session._id
  });

  targetQ.selectedOptionIndex = selectedOptionIndex;
  targetQ.userAnswer = String(answerText || '').trim();
  targetQ.answeredAt = new Date();
  targetQ.evaluation = evalResult;

  const answered = session.questions.filter((q) => Boolean(q.answeredAt));
  const avgScore = answered.length > 0
    ? answered.reduce((acc, q) => acc + (q.evaluation?.scoreRatio ?? 0), 0) / answered.length
    : 0;

  session.overallScore = Math.round(avgScore * 100);
  session.skillBreakdown = buildSkillBreakdown(session.questions);

  const reachedLimit = answered.length >= session.maxQuestions;

  if (reachedLimit) {
    session.status = 'COMPLETED';
    session.completedAt = new Date();

    if (!session.evidenceWritten) {
      for (const sb of session.skillBreakdown) {
        try {
          await ingestAdapterPayload(userId, 'assessment', {
            assessmentId: String(session._id),
            title: session.title,
            skillName: sb.skillName,
            scoreRatio: sb.averageScoreRatio,
            activityDate: session.completedAt
          });
        } catch {}
      }
      session.evidenceWritten = true;
    }
  } else {
    const skillNames = session.targetSkills.map((s) => s.skillName);
    const history = answered.map((q) => ({
      questionId: q.questionId,
      skill: q.skill,
      difficulty: q.difficulty,
      scoreRatio: q.evaluation?.scoreRatio ?? 0,
      isCorrect: Boolean(q.evaluation?.isCorrect)
    }));

    const nextQ = await fetchAdaptiveQuestion(skillNames, history, session.currentDifficulty, {
      userId,
      sessionId: session._id
    });
    session.currentDifficulty = nextQ.adaptedDifficulty || nextQ.difficulty || session.currentDifficulty;
    session.questions.push({
      questionId: nextQ.questionId,
      skill: nextQ.skill,
      difficulty: nextQ.difficulty,
      taskType: nextQ.taskType,
      prompt: nextQ.prompt,
      codeSnippet: nextQ.codeSnippet || '',
      options: nextQ.options || [],
      correctIndex: nextQ.correctIndex,
      expectedKeywords: nextQ.expectedKeywords || [],
      minWords: nextQ.minWords || 12,
      rubricSummary: nextQ.rubricSummary || '',
      explanation: nextQ.explanation || ''
    });
  }

  await session.save();

  if (session.status === 'COMPLETED') {
    try {
      await MatchResult.updateMany({ user: userId }, { $set: { isStale: true } });
    } catch {}
    await refreshReadinessIfInitialized(userId, { triggerReason: 'ASSESSMENT_COMPLETED' });

    eventBus.emitEvidenceUpdated(userId, {
      source: 'ASSESSMENT',
      sessionId: String(session._id),
      skills: session.skillBreakdown.map((s) => s.skillName)
    });

    eventBus.emitAssessmentCompleted(userId, {
      sessionId: String(session._id),
      title: session.title,
      overallScore: session.overallScore
    });

    await eventBus.notifyUser(userId, {
      type: 'PROCESSING_COMPLETE',
      category: 'READINESS',
      title: `Assessment Completed (${session.overallScore}%)`,
      message: `${session.title} verified ${session.skillBreakdown.length} skill(s) in your Evidence Graph.`,
      actionUrl: `/assessments?session=${session._id}`,
      metadata: { sessionId: String(session._id), overallScore: session.overallScore },
      dedupKey: `assessment_done_${session._id}`
    });
  }

  return {
    lastEvaluation: {
      questionId: targetQ.questionId,
      skill: targetQ.skill,
      ...evalResult,
      explanation: targetQ.explanation,
      correctIndex: targetQ.correctIndex
    },
    session: serializeSession(session)
  };
}

async function listAssessmentSessions(userId) {
  const sessions = await AssessmentSession.find({ user: userId })
    .sort({ createdAt: -1 })
    .limit(20);
  return sessions.map(serializeSession);
}

async function getAssessmentSession(userId, sessionId) {
  const session = await AssessmentSession.findOne({ _id: sessionId, user: userId });
  if (!session) return null;
  return serializeSession(session);
}

async function abandonAssessmentSession(userId, sessionId) {
  const session = await AssessmentSession.findOne({ _id: sessionId, user: userId });
  if (!session) throw new Error('Assessment session not found.');
  if (session.status === 'COMPLETED') {
    throw new Error('Completed sessions cannot be abandoned.');
  }
  session.status = 'ABANDONED';
  await session.save();
  return serializeSession(session);
}

module.exports = {
  getAssessmentRecommendations,
  startAssessmentSession,
  submitAssessmentAnswer,
  listAssessmentSessions,
  getAssessmentSession,
  abandonAssessmentSession
};

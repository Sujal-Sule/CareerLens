import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  XCircle
} from 'lucide-react';
import { API_BASE, formatDateTime } from '../utils/opportunityHelpers';
import { invalidateWorkspaceCache } from '../utils/workspaceCache';

const Assessments = () => {
  const token = localStorage.getItem('token');
  const [searchParams] = useSearchParams();

  const targetTypeParam = searchParams.get('targetType') || '';
  const targetKeyParam = searchParams.get('targetKey') || '';
  const preselectSkillParam = searchParams.get('skill') || '';
  const sessionParam = searchParams.get('session') || '';

  const [recommendations, setRecommendations] = useState([]);
  const [selectedSkills, setSelectedSkills] = useState([]);
  const [customSkill, setCustomSkill] = useState('');
  const [maxQuestions, setMaxQuestions] = useState(6);

  const [sessions, setSessions] = useState([]);
  const [activeSession, setActiveSession] = useState(null);
  const [lastFeedback, setLastFeedback] = useState(null);

  const [selectedOptionIndex, setSelectedOptionIndex] = useState(null);
  const [answerText, setAnswerText] = useState('');

  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (targetTypeParam) qs.set('targetType', targetTypeParam);
      if (targetKeyParam) qs.set('targetKey', targetKeyParam);

      const [recRes, sessRes] = await Promise.all([
        fetch(`${API_BASE}/api/assessments/recommendations?${qs.toString()}`, {
          headers: { Authorization: `Bearer ${token}` }
        }),
        fetch(`${API_BASE}/api/assessments/sessions`, {
          headers: { Authorization: `Bearer ${token}` }
        })
      ]);

      const recData = await recRes.json();
      if (recRes.ok && recData.success) {
        const recs = recData.recommendations || [];
        setRecommendations(recs);
        setSelectedSkills((prev) => {
          if (prev.length > 0) return prev;
          if (preselectSkillParam) {
            return [preselectSkillParam];
          }
          return recs.slice(0, 3).map((r) => r.skillName);
        });
      }

      const sessData = await sessRes.json();
      if (sessRes.ok && sessData.success) {
        setSessions(sessData.sessions || []);
      }
    } catch (err) {
      setError(err.message || 'Could not load assessments.');
    } finally {
      setLoading(false);
    }
  }, [token, targetTypeParam, targetKeyParam, preselectSkillParam]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  useEffect(() => {
    const onLiveUpdate = () => loadWorkspace();
    window.addEventListener('careerlens:assessment_completed', onLiveUpdate);
    return () => window.removeEventListener('careerlens:assessment_completed', onLiveUpdate);
  }, [loadWorkspace]);

  useEffect(() => {
    if (!sessionParam) return;
    handleOpenSession(sessionParam);
  }, [sessionParam]);

  const toggleSkill = (name) => {
    setSelectedSkills((prev) =>
      prev.includes(name) ? prev.filter((s) => s !== name) : [...prev, name]
    );
  };

  const handleAddCustomSkill = (e) => {
    e.preventDefault();
    const clean = customSkill.trim();
    if (!clean) return;
    if (!selectedSkills.some((s) => s.toLowerCase() === clean.toLowerCase())) {
      setSelectedSkills((prev) => [...prev, clean]);
    }
    setCustomSkill('');
  };

  const handleStartSession = async () => {
    setStarting(true);
    setError('');
    setLastFeedback(null);
    setSelectedOptionIndex(null);
    setAnswerText('');

    try {
      const res = await fetch(`${API_BASE}/api/assessments/sessions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          targetType: targetTypeParam || 'SKILLS',
          targetKey: targetKeyParam || '',
          skills: selectedSkills,
          maxQuestions
        })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || 'Could not start assessment session.');
        return;
      }
      setActiveSession(data.session);
      await loadWorkspace();
    } catch (err) {
      setError(err.message || 'Failed to start assessment.');
    } finally {
      setStarting(false);
    }
  };

  const handleOpenSession = async (sessionId) => {
    setError('');
    setLastFeedback(null);
    setSelectedOptionIndex(null);
    setAnswerText('');
    try {
      const res = await fetch(`${API_BASE}/api/assessments/sessions/${sessionId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setActiveSession(data.session);
      } else {
        setError(data.error || 'Could not load session.');
      }
    } catch (err) {
      setError(err.message || 'Failed to load session.');
    }
  };

  const handleSubmitAnswer = async (e) => {
    e.preventDefault();
    if (!activeSession?.activeQuestion) return;

    const q = activeSession.activeQuestion;
    if ((q.taskType === 'MCQ' || q.taskType === 'CODE_TRACE') && selectedOptionIndex === null) {
      setError('Please select an answer option before submitting.');
      return;
    }
    if (q.taskType === 'SHORT_EXPLANATION' && answerText.trim().length < 8) {
      setError('Please write a brief technical explanation before submitting.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const res = await fetch(`${API_BASE}/api/assessments/sessions/${activeSession._id}/answer`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          questionId: q.questionId,
          selectedOptionIndex,
          answerText
        })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || 'Could not evaluate answer.');
        return;
      }
      setLastFeedback(data.lastEvaluation || null);
      setActiveSession(data.session);
      setSelectedOptionIndex(null);
      setAnswerText('');
      if (data.session?.status === 'COMPLETED') {
        invalidateWorkspaceCache(['profile', 'dashboard', 'readiness']);
      }
      await loadWorkspace();
    } catch (err) {
      setError(err.message || 'Failed to submit answer.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAbandonSession = async (sessionId) => {
    setError('');
    try {
      const res = await fetch(`${API_BASE}/api/assessments/sessions/${sessionId}/abandon`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        if (activeSession?._id === sessionId) {
          setActiveSession(null);
          setLastFeedback(null);
        }
        await loadWorkspace();
      }
    } catch (err) {
      setError(err.message || 'Could not abandon session.');
    }
  };

  const currentQuestion = activeSession?.activeQuestion || null;

  return (
    <div className="ws-page">
      <header className="ws-header">
        <div className="cl-header-copy">
          <span className="cl-kicker">Skill Verification</span>
          <h1 className="cl-title">Adaptive Skill Assessments</h1>
          <p className="cl-subtitle">
            Targeted diagnostics for claimed, weak, or gap skills—adapting difficulty and topic based on your answers.
          </p>
        </div>

        <div className="cl-header-actions">
          {activeSession && (
            <button
              type="button"
              onClick={() => {
                setActiveSession(null);
                setLastFeedback(null);
              }}
              className="cl-btn cl-btn-secondary"
            >
              <RotateCcw size={14} /> New Assessment Setup
            </button>
          )}
        </div>
      </header>

      {error && (
        <div className="ws-band">
          <div style={{
            padding: '10px 14px',
            borderRadius: '6px',
            background: 'var(--status-error-bg)',
            border: '1px solid var(--status-error-border)',
            color: 'var(--status-error-text)',
            fontSize: '0.82rem',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}>
            <AlertTriangle size={15} />
            <span>{error}</span>
          </div>
        </div>
      )}

      <div className="ws-split-shell">
        <div className="ws-split-primary">
          {!activeSession ? (
            <section className="ws-pane-block" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div className="cl-section-header">
                <h2 className="cl-section-title">
                  <Sparkles size={16} color="var(--accent-status)" />
                  Recommended Skills to Verify
                </h2>
                <span className="cl-section-meta">{selectedSkills.length} selected</span>
              </div>

              <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                Select skills from your gap/claim list (or add any skill manually) to generate an adaptive check. Questions automatically step difficulty up on strong answers and probe fundamentals when gaps appear.
              </p>

              {loading ? (
                <div className="ws-subsurface" style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  Scanning skill graph for weak or unverified areas...
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: '8px' }}>
                  {recommendations.map((rec) => {
                    const checked = selectedSkills.includes(rec.skillName);
                    return (
                      <label
                        key={rec.skillName}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '8px',
                          padding: '9px 11px',
                          borderRadius: '8px',
                          background: checked ? 'var(--bg-surface-elevated)' : 'var(--bg-surface)',
                          border: `1px solid ${checked ? 'var(--accent-status)' : 'var(--line-subtle)'}`,
                          cursor: 'pointer'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleSkill(rec.skillName)}
                          />
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {rec.skillName}
                            </div>
                            <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                              {rec.reason.replace(/_/g, ' ')}
                            </div>
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}

              <form onSubmit={handleAddCustomSkill} style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <input
                  type="text"
                  className="cl-input"
                  style={{ flex: 1, minWidth: '200px' }}
                  placeholder="Add custom skill (e.g. Docker, TypeScript, PostgreSQL)..."
                  value={customSkill}
                  onChange={(e) => setCustomSkill(e.target.value)}
                />
                <button type="submit" className="cl-btn cl-btn-secondary">
                  <Plus size={14} /> Add Skill
                </button>
              </form>

              {selectedSkills.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  {selectedSkills.map((sk) => (
                    <span
                      key={sk}
                      className="cl-badge cl-badge-neutral"
                      style={{ cursor: 'pointer', padding: '4px 9px' }}
                      onClick={() => toggleSkill(sk)}
                      title="Click to remove"
                    >
                      {sk} ×
                    </span>
                  ))}
                </div>
              )}

              <div className="ws-subsurface" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Session Length:</span>
                  <select
                    value={maxQuestions}
                    onChange={(e) => setMaxQuestions(Number(e.target.value))}
                    className="cl-select"
                    style={{ width: 'auto' }}
                  >
                    <option value={4}>4 Questions (Quick Check)</option>
                    <option value={6}>6 Questions (Standard)</option>
                    <option value={8}>8 Questions (Deep Diagnostic)</option>
                  </select>
                </div>

                <button
                  type="button"
                  onClick={handleStartSession}
                  disabled={starting || selectedSkills.length === 0}
                  className="cl-btn cl-btn-primary"
                >
                  <Play size={14} />
                  {starting ? 'Generating Assessment...' : 'Start Adaptive Assessment'}
                </button>
              </div>
            </section>
          ) : activeSession.status === 'IN_PROGRESS' && currentQuestion ? (
            <section className="ws-pane-block" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                <div>
                  <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    Question {activeSession.answeredCount + 1} of {activeSession.maxQuestions}
                  </span>
                  <h2 style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                    {activeSession.title}
                  </h2>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span className="cl-badge cl-badge-neutral">{currentQuestion.skill}</span>
                  <span className={`cl-badge ${currentQuestion.difficulty === 'HARD' ? 'cl-badge-error' : currentQuestion.difficulty === 'EASY' ? 'cl-badge-success' : 'cl-badge-warn'}`}>
                    {currentQuestion.difficulty}
                  </span>
                  <span className="cl-badge cl-badge-neutral">{currentQuestion.taskType.replace(/_/g, ' ')}</span>
                </div>
              </div>

              <div style={{ height: '6px', width: '100%', background: 'var(--line-subtle)', borderRadius: '999px', overflow: 'hidden' }}>
                <div style={{
                  height: '100%',
                  width: `${Math.round((activeSession.answeredCount / activeSession.maxQuestions) * 100)}%`,
                  background: 'var(--accent-status)',
                  transition: 'width 0.3s ease'
                }} />
              </div>

              {lastFeedback && (
                <div style={{
                  padding: '10px 12px',
                  borderRadius: '8px',
                  background: lastFeedback.isCorrect ? 'var(--status-success-bg)' : 'var(--status-warn-bg)',
                  border: `1px solid ${lastFeedback.isCorrect ? 'var(--status-success-border)' : 'var(--status-warn-border)'}`,
                  color: lastFeedback.isCorrect ? 'var(--status-success-text)' : 'var(--status-warn-text)',
                  fontSize: '0.78rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '4px'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontWeight: 700 }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      {lastFeedback.isCorrect ? <CheckCircle2 size={15} /> : <XCircle size={15} />}
                      Previous ({lastFeedback.skill}): {Math.round((lastFeedback.scoreRatio || 0) * 100)}%
                    </span>
                    <span style={{ fontSize: '0.7rem', fontWeight: 600 }}>
                      Uncertainty: ±{Math.round((lastFeedback.evaluationUncertainty || 0.05) * 100)}%
                    </span>
                  </div>
                  <div>{lastFeedback.feedback}</div>
                  {lastFeedback.uncertaintyNote && (
                    <div style={{ fontSize: '0.7rem', opacity: 0.9 }}>{lastFeedback.uncertaintyNote}</div>
                  )}
                </div>
              )}

              <form onSubmit={handleSubmitAnswer} className="ws-subsurface" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div style={{ fontSize: '0.95rem', fontWeight: 600, color: 'var(--text-primary)', lineHeight: 1.5 }}>
                  {currentQuestion.prompt}
                </div>

                {currentQuestion.codeSnippet && (
                  <pre style={{
                    padding: '12px',
                    borderRadius: '8px',
                    background: '#0d1117',
                    color: '#e6edf3',
                    fontSize: '0.8rem',
                    overflowX: 'auto',
                    margin: 0
                  }}>
                    <code>{currentQuestion.codeSnippet}</code>
                  </pre>
                )}

                {currentQuestion.taskType === 'SHORT_EXPLANATION' ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <textarea
                      rows={5}
                      className="cl-textarea"
                      placeholder="Write your technical explanation here (cover key mechanism, trade-off, and verification)..."
                      value={answerText}
                      onChange={(e) => setAnswerText(e.target.value)}
                    />
                    <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                      Rubric target: {currentQuestion.rubricSummary}
                    </span>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {(currentQuestion.options || []).map((opt, idx) => {
                      const active = selectedOptionIndex === idx;
                      return (
                        <label
                          key={idx}
                          style={{
                            display: 'flex',
                            alignItems: 'flex-start',
                            gap: '10px',
                            padding: '10px 12px',
                            borderRadius: '8px',
                            background: active ? 'var(--bg-surface-elevated)' : 'var(--bg-surface)',
                            border: `1.5px solid ${active ? 'var(--accent-status)' : 'var(--line-subtle)'}`,
                            cursor: 'pointer',
                            fontSize: '0.84rem',
                            color: 'var(--text-primary)'
                          }}
                        >
                          <input
                            type="radio"
                            name="mcqOption"
                            checked={active}
                            onChange={() => setSelectedOptionIndex(idx)}
                            style={{ marginTop: '3px' }}
                          />
                          <span>{opt}</span>
                        </label>
                      );
                    })}
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
                  <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                    Running score: {activeSession.overallScore}%
                  </span>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button
                      type="button"
                      onClick={() => handleAbandonSession(activeSession._id)}
                      className="cl-btn cl-btn-secondary cl-btn-sm"
                    >
                      <Trash2 size={12} /> Abandon
                    </button>
                    <button type="submit" disabled={submitting} className="cl-btn cl-btn-primary">
                      <Send size={13} />
                      {submitting ? 'Evaluating...' : 'Submit Answer'}
                    </button>
                  </div>
                </div>
              </form>
            </section>
          ) : (
            <section className="ws-pane-block" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div className="cl-match-hero">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                    <span style={{ fontSize: '2.2rem', fontWeight: 800, color: activeSession.overallScore >= 70 ? 'var(--accent-status)' : 'var(--status-warn-text)' }}>
                      {activeSession.overallScore}%
                    </span>
                    <div>
                      <div style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--text-primary)' }}>{activeSession.title}</div>
                      <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                        Completed {formatDateTime(activeSession.completedAt || activeSession.createdAt)} • {activeSession.answeredCount} questions evaluated
                      </div>
                    </div>
                  </div>
                  <span className="cl-badge cl-badge-success">COMPLETED</span>
                </div>

                {activeSession.evidenceWritten && (
                  <div style={{
                    padding: '9px 12px',
                    borderRadius: '6px',
                    background: 'var(--status-success-bg)',
                    border: '1px solid var(--status-success-border)',
                    color: 'var(--status-success-text)',
                    fontSize: '0.76rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '8px'
                  }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}>
                      <ShieldCheck size={15} />
                      Assessment results written to your Skill Evidence Graph &amp; Readiness Roadmap.
                    </span>
                    <div style={{ display: 'flex', gap: '10px' }}>
                      <Link to="/profile?tab=Skills" className="dash-text-link" style={{ fontSize: '0.74rem', fontWeight: 700 }}>
                        Skill Graph <ExternalLink size={11} />
                      </Link>
                      <Link to="/readiness" className="dash-text-link" style={{ fontSize: '0.74rem', fontWeight: 700 }}>
                        Readiness <ExternalLink size={11} />
                      </Link>
                    </div>
                  </div>
                )}
              </div>

              <div>
                <h3 style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '8px' }}>
                  Skill Performance &amp; Uncertainty Breakdown
                </h3>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px' }}>
                  {(activeSession.skillBreakdown || []).map((sb) => (
                    <div key={sb.skillName} className="cl-skill-card">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontWeight: 700, fontSize: '0.86rem', color: 'var(--text-primary)' }}>{sb.skillName}</span>
                        <span style={{ fontWeight: 700, color: sb.averageScoreRatio >= 0.7 ? 'var(--accent-status)' : 'var(--status-warn-text)' }}>
                          {Math.round((sb.averageScoreRatio || 0) * 100)}%
                        </span>
                      </div>
                      <div className="cl-skill-meter">
                        <div
                          className={`cl-skill-meter-fill ${sb.averageScoreRatio >= 0.7 ? 'strong' : sb.averageScoreRatio >= 0.4 ? 'weak' : 'gap'}`}
                          style={{ width: `${Math.max(8, Math.round((sb.averageScoreRatio || 0) * 100))}%` }}
                        />
                      </div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        {sb.questionsCount} question(s) • Eval uncertainty ±{Math.round((sb.avgUncertainty || 0.05) * 100)}%
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h3 style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '8px' }}>
                  Question-by-Question Review
                </h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {(activeSession.questions || []).map((q, idx) => (
                    <div key={q.questionId} className="ws-subsurface" style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
                        <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                          Q{idx + 1}. {q.skill} ({q.difficulty})
                        </span>
                        <span className={`cl-badge ${q.evaluation?.isCorrect ? 'cl-badge-success' : 'cl-badge-warn'}`}>
                          {Math.round((q.evaluation?.scoreRatio || 0) * 100)}% • ±{Math.round((q.evaluation?.evaluationUncertainty || 0.05) * 100)}% uncertainty
                        </span>
                      </div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-primary)' }}>{q.prompt}</div>
                      <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>{q.evaluation?.feedback}</div>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          )}
        </div>

        <aside className="ws-split-secondary job-detail-rail">
          <section className="ws-pane-block">
            <div className="cl-section-header">
              <h3 style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <ClipboardCheck size={15} /> Assessment Sessions ({sessions.length})
              </h3>
              <button type="button" onClick={loadWorkspace} className="cl-btn cl-btn-xs cl-btn-secondary">
                <RefreshCw size={12} />
              </button>
            </div>

            {sessions.length === 0 ? (
              <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                No assessment sessions yet. Select weak or unverified skills on the left to start your first diagnostic.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {sessions.map((s) => {
                  const isCurrent = activeSession?._id === s._id;
                  return (
                    <div
                      key={s._id}
                      onClick={() => handleOpenSession(s._id)}
                      className="ws-subsurface"
                      style={{
                        cursor: 'pointer',
                        borderColor: isCurrent ? 'var(--accent-status)' : undefined,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '4px'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                        <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-primary)' }}>{s.title}</span>
                        <span className={`cl-badge ${s.status === 'COMPLETED' ? 'cl-badge-success' : 'cl-badge-warn'}`} style={{ fontSize: '0.64rem' }}>
                          {s.status === 'IN_PROGRESS' ? `Resume (${s.answeredCount}/${s.maxQuestions})` : `${s.overallScore}%`}
                        </span>
                      </div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                        {formatDateTime(s.createdAt)}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
};

export default Assessments;

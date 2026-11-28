import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Briefcase,
  CheckCircle2,
  ExternalLink,
  FolderGit2,
  Info,
  MessageSquare,
  Play,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2
} from 'lucide-react';
import { API_BASE, formatDateTime } from '../utils/opportunityHelpers';
import { invalidateWorkspaceCache } from '../utils/workspaceCache';

const TURN_TYPE_LABELS = {
  PROJECT_DEEP_DIVE: 'Project Deep Dive',
  FOLLOW_UP: 'Dynamic Follow-Up',
  GAP_PROBE: 'Skill Gap Probe',
  ROLE_SCENARIO: 'Role Scenario',
  BEHAVIORAL_STAR: 'Behavioral (STAR)'
};

const Interviews = () => {
  const token = localStorage.getItem('token');
  const [searchParams] = useSearchParams();

  const initialTargetType = searchParams.get('targetType') || 'GENERAL';
  const initialTargetKey = searchParams.get('targetKey') || '';
  const sessionParam = searchParams.get('session') || '';

  const [targetType, setTargetType] = useState(initialTargetType);
  const [targetKey, setTargetKey] = useState(initialTargetKey);
  const [customRole, setCustomRole] = useState('');
  const [maxTurns, setMaxTurns] = useState(5);

  const [contextPreview, setContextPreview] = useState(null);
  const [opportunities, setOpportunities] = useState([]);
  const [readinessTargets, setReadinessTargets] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [activeSession, setActiveSession] = useState(null);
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
      if (targetType) qs.set('targetType', targetType);
      if (targetKey) qs.set('targetKey', targetKey);
      if (customRole.trim()) qs.set('targetRole', customRole.trim());

      const [ctxRes, sessRes] = await Promise.all([
        fetch(`${API_BASE}/api/interviews/context?${qs.toString()}`, {
          headers: { Authorization: `Bearer ${token}` }
        }),
        fetch(`${API_BASE}/api/interviews/sessions`, {
          headers: { Authorization: `Bearer ${token}` }
        })
      ]);

      const ctxData = await ctxRes.json();
      if (ctxRes.ok && ctxData.success) {
        setContextPreview(ctxData.context || null);
        setOpportunities(ctxData.opportunities || []);
        setReadinessTargets(ctxData.readinessTargets || []);
      }

      const sessData = await sessRes.json();
      if (sessRes.ok && sessData.success) {
        setSessions(sessData.sessions || []);
      }
    } catch (err) {
      setError(err.message || 'Could not load interview preparation workspace.');
    } finally {
      setLoading(false);
    }
  }, [token, targetType, targetKey, customRole]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  useEffect(() => {
    const onLiveUpdate = () => loadWorkspace();
    window.addEventListener('careerlens:interview_completed', onLiveUpdate);
    return () => window.removeEventListener('careerlens:interview_completed', onLiveUpdate);
  }, [loadWorkspace]);

  const handleOpenSession = useCallback(async (sessionId) => {
    setError('');
    setAnswerText('');
    try {
      const res = await fetch(`${API_BASE}/api/interviews/sessions/${sessionId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setActiveSession(data.session);
      } else {
        setError(data.error || 'Could not load interview session.');
      }
    } catch (err) {
      setError(err.message || 'Network error loading interview session.');
    }
  }, [token]);

  useEffect(() => {
    if (!sessionParam) return;
    handleOpenSession(sessionParam);
  }, [sessionParam, handleOpenSession]);

  const handleStartSession = async () => {
    setStarting(true);
    setError('');
    setAnswerText('');
    try {
      const res = await fetch(`${API_BASE}/api/interviews/sessions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          targetType,
          targetKey,
          targetRole: customRole.trim(),
          maxTurns
        })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || 'Could not start AI interview.');
        return;
      }
      setActiveSession(data.session);
      await loadWorkspace();
    } catch (err) {
      setError(err.message || 'Failed to start AI interview.');
    } finally {
      setStarting(false);
    }
  };

  const handleSubmitTurn = async (e, finishEarly = false) => {
    if (e) e.preventDefault();
    if (!activeSession?.activeTurn) return;

    if (!finishEarly && answerText.trim().length < 10) {
      setError('Please write a detailed response (at least 10 characters) before submitting.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const res = await fetch(`${API_BASE}/api/interviews/sessions/${activeSession._id}/answer`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          turnIndex: activeSession.activeTurn.turnIndex,
          answerText: answerText.trim() || 'Ended session early.',
          finishEarly
        })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || 'Could not evaluate answer.');
        return;
      }
      setActiveSession(data.session);
      setAnswerText('');
      if (data.session?.status === 'COMPLETED') {
        invalidateWorkspaceCache(['profile', 'dashboard', 'readiness']);
      }
      await loadWorkspace();
    } catch (err) {
      setError(err.message || 'Network error submitting answer.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAbandon = async (sessionId) => {
    setError('');
    try {
      const res = await fetch(`${API_BASE}/api/interviews/sessions/${sessionId}/abandon`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        if (activeSession?._id === sessionId) {
          setActiveSession(null);
        }
        await loadWorkspace();
      }
    } catch (err) {
      setError(err.message || 'Could not abandon interview.');
    }
  };

  const activeTurn = activeSession?.activeTurn || null;
  const completedTurns = (activeSession?.turns || []).filter((t) => Boolean(t.answeredAt));

  return (
    <div className="ws-page">
      <header className="ws-header">
        <div className="cl-header-copy">
          <span className="cl-kicker">Interview Preparation</span>
          <h1 className="cl-title">AI Interview Practice</h1>
          <p className="cl-subtitle">
            Role- and project-specific technical interviews with dynamic follow-up questions, rubric criteria, and preparation guidance.
          </p>
        </div>

        <div className="cl-header-actions">
          {activeSession && (
            <button
              type="button"
              onClick={() => {
                setActiveSession(null);
                setAnswerText('');
              }}
              className="cl-btn cl-btn-secondary"
            >
              <RotateCcw size={14} /> New Interview Setup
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
                  Configure Personalized Interview
                </h2>
                <span className="cl-badge cl-badge-neutral">Text-Based Practice</span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>
                    Interview Focus Target
                  </label>
                  <select
                    className="cl-select"
                    value={targetType}
                    onChange={(e) => {
                      setTargetType(e.target.value);
                      setTargetKey('');
                    }}
                  >
                    <option value="GENERAL">General / Target Role Profile</option>
                    <option value="OPPORTUNITY">Specific Saved Job Opportunity</option>
                    <option value="ROLE">Readiness Target Role</option>
                  </select>
                </div>

                {targetType === 'OPPORTUNITY' && (
                  <div>
                    <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>
                      Select Saved Job
                    </label>
                    <select
                      className="cl-select"
                      value={targetKey}
                      onChange={(e) => setTargetKey(e.target.value)}
                    >
                      <option value="">Choose an opportunity...</option>
                      {opportunities.map((o) => (
                        <option key={o._id} value={o._id}>
                          {o.title} — {o.company}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {targetType === 'ROLE' && (
                  <div>
                    <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>
                      Select Readiness Role
                    </label>
                    <select
                      className="cl-select"
                      value={targetKey}
                      onChange={(e) => setTargetKey(e.target.value)}
                    >
                      <option value="">Choose a evaluated role...</option>
                      {readinessTargets.map((r) => (
                        <option key={r.targetKey} value={r.targetKey}>
                          {r.targetLabel || r.targetKey} ({r.overallScore}%)
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {targetType === 'GENERAL' && (
                  <div>
                    <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>
                      Target Role Override (optional)
                    </label>
                    <input
                      type="text"
                      className="cl-input"
                      placeholder={contextPreview?.targetRole || 'e.g. Backend Engineer'}
                      value={customRole}
                      onChange={(e) => setCustomRole(e.target.value)}
                    />
                  </div>
                )}
              </div>

              {loading ? (
                <div className="ws-subsurface" style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  Loading your projects, skills, and gap profile...
                </div>
              ) : contextPreview && (
                <div className="ws-subsurface" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-primary)', textTransform: 'uppercase' }}>
                    Interview Personalization Basis
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '10px', fontSize: '0.76rem' }}>
                    <div>
                      <div style={{ fontWeight: 700, color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '5px', marginBottom: '4px' }}>
                        <FolderGit2 size={13} /> Your Projects ({contextPreview.studentProjects?.length || 0})
                      </div>
                      {contextPreview.studentProjects?.length > 0 ? (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                          {contextPreview.studentProjects.slice(0, 4).map((p) => (
                            <span key={p.title} className="cl-badge cl-badge-neutral">{p.title}</span>
                          ))}
                        </div>
                      ) : (
                        <span style={{ color: 'var(--text-muted)' }}>No projects added yet; will focus on role scenarios.</span>
                      )}
                    </div>

                    <div>
                      <div style={{ fontWeight: 700, color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '5px', marginBottom: '4px' }}>
                        <Briefcase size={13} /> Targeted Gap Areas ({contextPreview.gaps?.length || 0})
                      </div>
                      {contextPreview.gaps?.length > 0 ? (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                          {contextPreview.gaps.map((g) => (
                            <span key={g} className="cl-badge cl-badge-warn">{g}</span>
                          ))}
                        </div>
                      ) : (
                        <span style={{ color: 'var(--text-muted)' }}>Will probe architecture &amp; edge cases across core skills.</span>
                      )}
                    </div>
                  </div>
                </div>
              )}

              <div className="ws-subsurface" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Interview Depth:</span>
                  <select
                    value={maxTurns}
                    onChange={(e) => setMaxTurns(Number(e.target.value))}
                    className="cl-select"
                    style={{ width: 'auto' }}
                  >
                    <option value={4}>4 Turns (Focused)</option>
                    <option value={5}>5 Turns (Standard)</option>
                    <option value={6}>6 Turns (Extended)</option>
                  </select>
                </div>

                <button
                  type="button"
                  onClick={handleStartSession}
                  disabled={starting}
                  className="cl-btn cl-btn-primary"
                >
                  <Play size={14} />
                  {starting ? 'Preparing Interview...' : 'Start Personalized Interview'}
                </button>
              </div>
            </section>
          ) : (
            <section className="ws-pane-block" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div className="cl-match-hero" style={{ marginBottom: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                  <div>
                    <div style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                      {activeSession.title}
                    </div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                      Turn {Math.min(activeSession.answeredCount + (activeTurn ? 1 : 0), activeSession.maxTurns)} of {activeSession.maxTurns} • Role: {activeSession.targetRole}
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontSize: '1.3rem', fontWeight: 800, color: activeSession.overallScore >= 70 ? 'var(--accent-status)' : 'var(--status-warn-text)' }}>
                      {activeSession.overallScore}%
                    </span>
                    <span className={`cl-badge ${activeSession.status === 'COMPLETED' ? 'cl-badge-success' : 'cl-badge-warn'}`}>
                      {activeSession.status}
                    </span>
                  </div>
                </div>

                {activeSession.status === 'COMPLETED' && activeSession.evidenceWritten && (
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
                      AI Practice evidence recorded in your Skill Graph (clearly labeled as practice, not formal certification).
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

              {completedTurns.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  {completedTurns.map((t) => {
                    const ev = t.evaluation || {};
                    const crit = ev.criteriaScores || {};
                    return (
                      <div key={t.turnIndex} className="ws-subsurface" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                            <span className="cl-badge cl-badge-neutral">Turn {t.turnIndex}</span>
                            <span className="cl-badge cl-badge-neutral">{TURN_TYPE_LABELS[t.turnType] || t.turnType}</span>
                            {t.focusSkill && <span className="cl-badge cl-badge-success">{t.focusSkill}</span>}
                            {t.projectTitle && <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Project: {t.projectTitle}</span>}
                          </div>
                          <span style={{ fontWeight: 700, fontSize: '0.84rem', color: (ev.evaluationScore || 0) >= 0.7 ? 'var(--accent-status)' : 'var(--status-warn-text)' }}>
                            {Math.round((ev.evaluationScore || 0) * 100)}%
                          </span>
                        </div>

                        <div style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                          {t.prompt}
                        </div>

                        <div style={{
                          padding: '8px 10px',
                          borderRadius: '6px',
                          background: 'var(--bg-surface)',
                          borderLeft: '2px solid var(--accent-status)',
                          fontSize: '0.78rem',
                          color: 'var(--text-secondary)',
                          whiteSpace: 'pre-wrap'
                        }}>
                          <strong style={{ color: 'var(--text-primary)' }}>Your Answer: </strong>
                          {t.userAnswer}
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(125px, 1fr))', gap: '6px', fontSize: '0.7rem' }}>
                          {[
                            ['Technical Depth', crit.technicalDepth],
                            ['Evidence Grounding', crit.evidenceGrounding],
                            ['Trade-offs & Edges', crit.tradeoffsAndEdgeCases],
                            ['Clarity & Structure', crit.clarityAndStructure]
                          ].map(([lbl, val]) => (
                            <div key={lbl} style={{ padding: '5px 8px', borderRadius: '5px', background: 'var(--bg-surface)', border: '1px solid var(--line-subtle)' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)', marginBottom: '3px' }}>
                                <span>{lbl}</span>
                                <strong style={{ color: 'var(--text-primary)' }}>{val ?? 0}%</strong>
                              </div>
                              <div className="cl-skill-meter" style={{ height: '4px' }}>
                                <div
                                  className={`cl-skill-meter-fill ${(val ?? 0) >= 65 ? 'strong' : (val ?? 0) >= 40 ? 'weak' : 'gap'}`}
                                  style={{ width: `${Math.max(5, val ?? 0)}%` }}
                                />
                              </div>
                            </div>
                          ))}
                        </div>

                        {ev.actionableFeedback && (
                          <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                            <strong style={{ color: 'var(--text-primary)' }}>Feedback: </strong>
                            {ev.actionableFeedback}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {activeSession.status === 'IN_PROGRESS' && activeTurn && (
                <form onSubmit={(e) => handleSubmitTurn(e, false)} className="ws-subsurface" style={{ borderColor: 'var(--accent-status)', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                    <span className="cl-badge cl-badge-warn">Active Turn {activeTurn.turnIndex}</span>
                    <span className="cl-badge cl-badge-neutral">{TURN_TYPE_LABELS[activeTurn.turnType] || activeTurn.turnType}</span>
                    {activeTurn.focusSkill && <span className="cl-badge cl-badge-success">{activeTurn.focusSkill}</span>}
                    {activeTurn.projectTitle && (
                      <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Project: {activeTurn.projectTitle}</span>
                    )}
                  </div>

                  <div style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1.5 }}>
                    {activeTurn.prompt}
                  </div>

                  {activeTurn.criteriaFocus?.length > 0 && (
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                      <span>Evaluated on:</span>
                      {activeTurn.criteriaFocus.map((c) => (
                        <span key={c} className="cl-badge cl-badge-neutral" style={{ fontSize: '0.66rem' }}>{c}</span>
                      ))}
                    </div>
                  )}

                  <textarea
                    rows={5}
                    className="cl-textarea"
                    placeholder="Answer as you would to an interviewer—mention specific architecture, trade-offs, failure handling, and project examples..."
                    value={answerText}
                    onChange={(e) => setAnswerText(e.target.value)}
                  />

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <button
                        type="button"
                        onClick={() => handleAbandon(activeSession._id)}
                        className="cl-btn cl-btn-xs cl-btn-secondary"
                      >
                        <Trash2 size={12} /> Abandon
                      </button>
                      {completedTurns.length >= 1 && (
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => handleSubmitTurn(null, true)}
                          className="cl-btn cl-btn-xs cl-btn-secondary"
                        >
                          Submit &amp; Finish Now
                        </button>
                      )}
                    </div>

                    <button type="submit" disabled={submitting} className="cl-btn cl-btn-primary">
                      <Send size={13} />
                      {submitting ? 'Evaluating Response...' : 'Submit Answer'}
                    </button>
                  </div>
                </form>
              )}

              {activeSession.status === 'COMPLETED' && (
                <div className="ws-subsurface" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <h3 style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                    Recommended Next Preparation
                  </h3>
                  <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: '5px' }}>
                    {(activeSession.recommendedPreparation || []).map((rec, i) => (
                      <li key={i}>{rec}</li>
                    ))}
                  </ul>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '6px', marginTop: '4px' }}>
                    <Info size={13} />
                    AI practice results inform preparation priorities and confidence signals without overstating production mastery.
                  </div>
                </div>
              )}
            </section>
          )}
        </div>

        <aside className="ws-split-secondary job-detail-rail">
          <section className="ws-pane-block">
            <div className="cl-section-header">
              <h3 style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <MessageSquare size={15} /> Interview History ({sessions.length})
              </h3>
              <button type="button" onClick={loadWorkspace} className="cl-btn cl-btn-xs cl-btn-secondary">
                <RefreshCw size={12} />
              </button>
            </div>

            {sessions.length === 0 ? (
              <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                No AI interview sessions yet. Configure a target role or opportunity on the left to start practicing.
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
                          {s.status === 'IN_PROGRESS' ? `Resume (${s.answeredCount}/${s.maxTurns})` : `${s.overallScore}%`}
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

export default Interviews;

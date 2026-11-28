import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  FileText,
  History,
  Layers,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Wrench
} from 'lucide-react';
import { API_BASE, formatDateTime } from '../utils/opportunityHelpers';
import {
  getWorkspaceCache,
  invalidateWorkspaceCache,
  setWorkspaceCache
} from '../utils/workspaceCache';

const STATUS_COLORS = {
  STRONG: 'var(--accent-status)',
  WEAK: '#d97706',
  MISSING: '#dc2626',
  CONFLICTED: '#dc2626'
};

const STATUS_BADGE_STYLE = {
  STRONG: {
    background: 'rgba(16, 185, 129, 0.12)',
    color: 'var(--accent-status)',
    border: '1px solid rgba(16, 185, 129, 0.28)'
  },
  WEAK: {
    background: 'rgba(245, 158, 11, 0.12)',
    color: '#d97706',
    border: '1px solid rgba(245, 158, 11, 0.3)'
  },
  MISSING: {
    background: 'rgba(239, 68, 68, 0.1)',
    color: '#dc2626',
    border: '1px solid rgba(239, 68, 68, 0.25)'
  },
  CONFLICTED: {
    background: 'rgba(220, 38, 38, 0.14)',
    color: '#dc2626',
    border: '1px solid rgba(220, 38, 38, 0.35)'
  }
};

const PRIORITY_BADGE_STYLE = {
  CRITICAL: {
    background: 'rgba(239, 68, 68, 0.12)',
    color: '#dc2626',
    border: '1px solid rgba(239, 68, 68, 0.28)'
  },
  HIGH: {
    background: 'rgba(245, 158, 11, 0.12)',
    color: '#d97706',
    border: '1px solid rgba(245, 158, 11, 0.3)'
  },
  MEDIUM: {
    background: 'rgba(59, 130, 246, 0.12)',
    color: '#2563eb',
    border: '1px solid rgba(59, 130, 246, 0.28)'
  },
  LOW: {
    background: 'var(--ws-chip-bg)',
    color: 'var(--text-secondary)',
    border: '1px solid var(--ws-chip-border)'
  }
};

const STEP_STATUS_OPTIONS = [
  { value: 'TODO', label: 'To Do' },
  { value: 'IN_PROGRESS', label: 'In Progress' },
  { value: 'COMPLETED', label: 'Done' }
];

const ACTION_TYPE_LABELS = {
  RESOLVE_CONFLICT: 'Resolve Conflict',
  VERIFY_EVIDENCE: 'Verify Claim',
  VERIFY_CLAIMED: 'Verify Claim',
  REFRESH_STALE: 'Refresh Evidence',
  REFRESH_EVIDENCE: 'Refresh Evidence',
  BUILD_PROJECT: 'Build Project',
  LEARN_FOUNDATION: 'Learn Foundation'
};

const TRIGGER_LABELS = {
  INITIAL: 'Baseline',
  MANUAL: 'Recalculated',
  ROLE_CHANGE: 'Target Switched',
  ROADMAP_PROGRESS: 'Roadmap Progress',
  DATA_CHANGE: 'Auto-Synced'
};

const formatStepTitle = (title) => {
  if (!title) return '';
  if (title.startsWith('Back ') && title.endsWith(' with Project Evidence')) {
    return title.replace(/^Back /, 'Verify ').replace(/ with Project Evidence$/, ' with Project Proof');
  }
  return title;
};

const ReadinessDonut = ({ score, certaintyLabel }) => {
  const val = Math.max(0, Math.min(100, score || 0));
  const radius = 48;
  const circ = 2 * Math.PI * radius;
  const dash = (val / 100) * circ;
  const strokeColor = val >= 75 ? 'var(--accent-status)' : val >= 50 ? '#d97706' : '#dc2626';
  const badgeStyle =
    certaintyLabel === 'HIGH'
      ? STATUS_BADGE_STYLE.STRONG
      : certaintyLabel === 'MODERATE'
        ? STATUS_BADGE_STYLE.WEAK
        : STATUS_BADGE_STYLE.MISSING;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
      <div style={{ position: 'relative', inlineSize: 120, blockSize: 120 }}>
        <svg viewBox="0 0 120 120" width="120" height="120" role="img" aria-label={`Overall readiness ${val}%`}>
          <circle
            cx="60"
            cy="60"
            r={radius}
            fill="none"
            stroke="var(--ws-chip-bg)"
            strokeWidth="10"
          />
          <circle
            cx="60"
            cy="60"
            r={radius}
            fill="none"
            stroke={strokeColor}
            strokeWidth="10"
            strokeDasharray={`${dash} ${circ - dash}`}
            strokeLinecap="round"
            transform="rotate(-90 60 60)"
            style={{ transition: 'stroke-dasharray 440ms cubic-bezier(0.22, 1, 0.36, 1), stroke 260ms ease' }}
          />
        </svg>
        <div style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center'
        }}>
          <span style={{ fontSize: '1.45rem', fontWeight: 800, color: 'var(--text-primary)', lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>
            {val}%
          </span>
          <span style={{ fontSize: '0.64rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)', marginTop: 3 }}>
            Ready
          </span>
        </div>
      </div>
      <span className="cl-badge" style={{ ...badgeStyle, fontSize: '0.68rem' }}>
        {certaintyLabel || 'LOW'} CERTAINTY
      </span>
    </div>
  );
};

const SnapshotTrendSparkline = ({ snapshots }) => {
  if (!snapshots || snapshots.length < 2) return null;
  const ordered = [...snapshots].reverse();
  const w = 180;
  const h = 32;
  const pad = 5;
  const stepX = (w - pad * 2) / Math.max(1, ordered.length - 1);
  const points = ordered
    .map((s, idx) => {
      const x = pad + idx * stepX;
      const score = Math.max(0, Math.min(100, s.overallReadinessScore || 0));
      const y = h - pad - (score / 100) * (h - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const latest = ordered[ordered.length - 1]?.overallReadinessScore ?? 0;
  const earliest = ordered[0]?.overallReadinessScore ?? 0;
  const netDelta = latest - earliest;

  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
      <svg
        width={w}
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        aria-label={`Readiness trend from ${earliest}% to ${latest}%`}
        style={{ display: 'block' }}
      >
        <polyline
          fill="none"
          stroke="var(--accent-status)"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={points}
        />
        {ordered.map((s, idx) => {
          const x = pad + idx * stepX;
          const score = Math.max(0, Math.min(100, s.overallReadinessScore || 0));
          const y = h - pad - (score / 100) * (h - pad * 2);
          return (
            <circle
              key={s._id || idx}
              cx={x}
              cy={y}
              r={idx === ordered.length - 1 ? 3 : 2}
              fill="var(--accent-status)"
            />
          );
        })}
      </svg>
      <span style={{ fontSize: '0.73rem', fontWeight: 700, color: netDelta >= 0 ? 'var(--accent-status)' : '#dc2626', fontVariantNumeric: 'tabular-nums' }}>
        {netDelta > 0 ? `+${netDelta}%` : netDelta < 0 ? `${netDelta}%` : 'Steady'}
      </span>
    </div>
  );
};

const TargetDropdown = ({
  roleProfiles,
  opportunities,
  activeValue,
  activeLabel,
  disabled,
  onSelect
}) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const listboxId = useId();
  const labelId = useId();

  useEffect(() => {
    if (!open) return undefined;
    const handleOutside = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleKey = (e) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const handleChoose = (targetType, targetKey) => {
    setOpen(false);
    const nextVal = `${targetType}:${targetKey}`;
    if (nextVal !== activeValue) {
      onSelect(targetType, targetKey);
    }
  };

  return (
    <div ref={rootRef} className="cl-dropdown">
      <span
        id={labelId}
        style={{
          display: 'block',
          fontSize: '0.68rem',
          fontWeight: 700,
          textTransform: 'uppercase',
          letterSpacing: '0.06em',
          color: 'var(--text-muted)',
          marginBottom: 3
        }}
      >
        Active Target
      </span>
      <button
        type="button"
        className="cl-dropdown-trigger"
        aria-labelledby={labelId}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {activeLabel || 'Select Target Role or Job'}
        </span>
        <ChevronDown
          size={15}
          style={{
            flexShrink: 0,
            color: 'var(--text-secondary)',
            transform: open ? 'rotate(180deg)' : 'none',
            transition: 'transform 140ms ease'
          }}
        />
      </button>

      {open && (
        <div
          id={listboxId}
          role="listbox"
          aria-labelledby={labelId}
          className="cl-dropdown-menu"
        >
          {roleProfiles.length > 0 && (
            <div>
              <div className="cl-dropdown-group-label">Target Role Profiles</div>
              {roleProfiles.map((rp) => {
                const val = `ROLE_PROFILE:${rp.key}`;
                const selected = val === activeValue;
                return (
                  <button
                    key={rp.key}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    className={`cl-dropdown-option ${selected ? 'active' : ''}`}
                    onClick={() => handleChoose('ROLE_PROFILE', rp.key)}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {rp.label}
                      </span>
                      {rp.matchesUserTarget && (
                        <span className="cl-tag" style={{ fontSize: '0.65rem', padding: '1px 5px' }}>
                          Target
                        </span>
                      )}
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0, color: 'var(--text-muted)', fontSize: '0.74rem' }}>
                      <span>{rp.requirementCount} skills</span>
                      {selected && <Check size={14} style={{ color: 'var(--accent-status)' }} />}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {opportunities.length > 0 && (
            <div style={{ marginTop: roleProfiles.length > 0 ? 6 : 0, borderTop: roleProfiles.length > 0 ? '1px solid var(--ws-border-soft)' : 'none', paddingTop: roleProfiles.length > 0 ? 4 : 0 }}>
              <div className="cl-dropdown-group-label">Tracked Opportunities</div>
              {opportunities.map((opp) => {
                const val = `OPPORTUNITY:${opp.id}`;
                const selected = val === activeValue;
                const displayLabel = `${opp.title}${opp.company ? ` @ ${opp.company}` : ''}`;
                return (
                  <button
                    key={opp.id}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    className={`cl-dropdown-option ${selected ? 'active' : ''}`}
                    onClick={() => handleChoose('OPPORTUNITY', opp.id)}
                  >
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {displayLabel}
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0, color: 'var(--text-muted)', fontSize: '0.74rem' }}>
                      <span>{opp.requirementCount} reqs</span>
                      {selected && <Check size={14} style={{ color: 'var(--accent-status)' }} />}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

const Readiness = () => {
  const token = localStorage.getItem('token');
  const [searchParams, setSearchParams] = useSearchParams();
  const queryTargetType = searchParams.get('targetType') || '';
  const queryTargetKey = searchParams.get('targetKey') || '';
  const cached = getWorkspaceCache('readiness', token)?.data || null;

  const [readiness, setReadiness] = useState(() => cached?.readiness || null);
  const [isStale, setIsStale] = useState(() => Boolean(cached?.isStale));
  const [roleProfiles, setRoleProfiles] = useState(() => cached?.roleProfiles || []);
  const [opportunities, setOpportunities] = useState(() => cached?.opportunities || []);
  const [snapshots, setSnapshots] = useState(() => cached?.snapshots || []);
  const [practiceHooks, setPracticeHooks] = useState(() => cached?.practiceHooks || null);
  const [loading, setLoading] = useState(() => !cached?.readiness || Boolean(queryTargetType && queryTargetKey));
  const [evaluating, setEvaluating] = useState(false);
  const [pendingTargetLabel, setPendingTargetLabel] = useState('');
  const [transitionKey, setTransitionKey] = useState(0);
  const [updatingStepKey, setUpdatingStepKey] = useState('');
  const [expandedReq, setExpandedReq] = useState('');
  const [expandedStepKey, setExpandedStepKey] = useState('');
  const [editingNoteKey, setEditingNoteKey] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
  const [reqFilter, setReqFilter] = useState('ALL');
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const scopeRef = useRef(null);
  const activeRequestIdRef = useRef(0);

  const runScopedTransition = useCallback((updateDOM) => {
    const scopeEl = scopeRef.current;
    const supportsScoped =
      scopeEl &&
      typeof Element !== 'undefined' &&
      'startViewTransition' in Element.prototype;

    if (!supportsScoped) {
      updateDOM();
      setTransitionKey((k) => k + 1);
      return;
    }

    try {
      const transition = scopeEl.startViewTransition(() => {
        flushSync(() => {
          updateDOM();
        });
      });
      transition.ready.catch(() => {});
    } catch {
      updateDOM();
      setTransitionKey((k) => k + 1);
    }
  }, []);

  const applyPayload = useCallback((data) => {
    setReadiness(data.readiness || null);
    setIsStale(Boolean(data.isStale));
    setRoleProfiles(data.roleProfiles || []);
    setOpportunities(data.opportunities || []);
    setSnapshots(data.snapshots || []);
    setPracticeHooks(data.practiceHooks || null);
    setWorkspaceCache('readiness', data, token);
    if (data.readiness?.activeTargetType && data.readiness?.activeTargetKey) {
      setWorkspaceCache(
        `readinessTarget:${data.readiness.activeTargetType}:${data.readiness.activeTargetKey}`,
        data,
        token
      );
    }
  }, [token]);

  const loadOverview = useCallback(async () => {
    try {
      const qs =
        queryTargetType && queryTargetKey
          ? `?targetType=${encodeURIComponent(queryTargetType)}&targetKey=${encodeURIComponent(queryTargetKey)}`
          : '';
      const res = await fetch(`${API_BASE}/api/readiness${qs}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok && data.success) {
        applyPayload(data);
        setErrorMessage('');
        if (data.autoRefreshed && !queryTargetType) {
          setStatusMessage('Synced readiness with latest profile and evidence changes.');
        }
      } else if (!res.ok) {
        setErrorMessage(data.error || 'Failed to load readiness analysis.');
      }
    } catch {
      setErrorMessage('Network error while loading readiness evaluation.');
    } finally {
      setLoading(false);
    }
  }, [token, applyPayload, queryTargetType, queryTargetKey]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    const handleReadinessUpdate = () => {
      loadOverview();
    };
    window.addEventListener('careerlens:readiness_updated', handleReadinessUpdate);
    window.addEventListener('careerlens:assessment_completed', handleReadinessUpdate);
    window.addEventListener('careerlens:interview_completed', handleReadinessUpdate);
    return () => {
      window.removeEventListener('careerlens:readiness_updated', handleReadinessUpdate);
      window.removeEventListener('careerlens:assessment_completed', handleReadinessUpdate);
      window.removeEventListener('careerlens:interview_completed', handleReadinessUpdate);
    };
  }, [loadOverview]);

  const resolveLabelForTarget = (targetType, targetKey) => {
    if (targetType === 'ROLE_PROFILE') {
      return roleProfiles.find((r) => r.key === targetKey)?.label || '';
    }
    if (targetType === 'OPPORTUNITY') {
      const opp = opportunities.find((o) => o.id === targetKey);
      return opp ? `${opp.title}${opp.company ? ` @ ${opp.company}` : ''}` : '';
    }
    return '';
  };

  const runEvaluation = async (targetType, targetKey, customNotice) => {
    const reqId = ++activeRequestIdRef.current;
    const isManualRecalc = Boolean(customNotice);
    const optimisticLabel = resolveLabelForTarget(targetType, targetKey);
    const targetCacheKey = `readinessTarget:${targetType}:${targetKey}`;
    const targetCached = !isManualRecalc ? getWorkspaceCache(targetCacheKey, token)?.data : null;

    setErrorMessage('');
    setStatusMessage('');
    setExpandedReq('');
    setExpandedStepKey('');
    setEditingNoteKey('');

    if (targetCached?.readiness) {
      runScopedTransition(() => {
        applyPayload(targetCached);
      });
    } else if (optimisticLabel) {
      setPendingTargetLabel(optimisticLabel);
    }

    setEvaluating(true);
    try {
      const res = await fetch(`${API_BASE}/api/readiness/evaluate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ targetType, targetKey })
      });
      const data = await res.json();
      if (reqId !== activeRequestIdRef.current) return;

      if (!res.ok || !data.success) {
        setErrorMessage(data.error || 'Could not evaluate readiness.');
        return;
      }
      setPendingTargetLabel('');
      runScopedTransition(() => {
        applyPayload(data);
      });
      invalidateWorkspaceCache(['dashboard']);
      if (queryTargetType || queryTargetKey) {
        setSearchParams({}, { replace: true });
      }
      if (customNotice) {
        setStatusMessage(customNotice);
      }
    } catch {
      if (reqId === activeRequestIdRef.current) {
        setErrorMessage('Network error while recalculating readiness.');
      }
    } finally {
      if (reqId === activeRequestIdRef.current) {
        setPendingTargetLabel('');
        setEvaluating(false);
      }
    }
  };

  const handleStepUpdate = async (stepKey, payload) => {
    setUpdatingStepKey(stepKey);
    setErrorMessage('');
    try {
      const res = await fetch(`${API_BASE}/api/readiness/roadmap/${encodeURIComponent(stepKey)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMessage(data.error || 'Could not update roadmap progress.');
        return;
      }
      applyPayload({
        readiness: data.readiness,
        isStale,
        roleProfiles,
        opportunities,
        snapshots: data.snapshots || snapshots,
        practiceHooks: data.practiceHooks || practiceHooks
      });
      invalidateWorkspaceCache(['dashboard']);
      if (payload.notes !== undefined) {
        setEditingNoteKey('');
      }
    } catch {
      setErrorMessage('Network error updating roadmap step.');
    } finally {
      setUpdatingStepKey('');
    }
  };

  const dims = readiness?.dimensions || {};
  const cats = readiness?.categoryScores || {};
  const breakdown = readiness?.requirementsBreakdown || [];
  const roadmap = readiness?.roadmap || [];

  const strongCount = breakdown.filter((r) => r.status === 'STRONG').length;
  const weakCount = breakdown.filter((r) => r.status === 'WEAK').length;
  const missingCount = breakdown.filter((r) => r.status === 'MISSING').length;
  const conflictedCount = breakdown.filter((r) => r.status === 'CONFLICTED').length;
  const gapCount = weakCount + missingCount + conflictedCount;
  const totalReqs = Math.max(1, breakdown.length);

  const filteredRequirements = breakdown.filter((item) => {
    if (reqFilter === 'GAPS') return item.status !== 'STRONG';
    if (reqFilter === 'STRONG') return item.status === 'STRONG';
    if (reqFilter === 'CONFLICTED') return item.status === 'CONFLICTED';
    return true;
  });

  const completedRoadmapCount = roadmap.filter((s) => s.completed || s.status === 'COMPLETED').length;
  const roadmapPercent = roadmap.length > 0 ? Math.round((completedRoadmapCount / roadmap.length) * 100) : 100;
  const activeSelectValue = readiness
    ? `${readiness.activeTargetType}:${readiness.activeTargetKey}`
    : '';

  const dimensionBars = [
    { label: 'Coverage', value: dims.coverageScore ?? 0, color: 'var(--accent-status)' },
    { label: 'Evidence Strength', value: dims.evidenceStrengthScore ?? 0, color: 'var(--ws-pipe-applied)' },
    { label: 'Freshness', value: dims.freshnessScore ?? 0, color: 'var(--ws-pipe-offer)' },
    { label: 'Certainty', value: Math.max(0, 100 - (dims.uncertaintyScore ?? 100)), color: (dims.uncertaintyScore ?? 100) > 55 ? '#d97706' : 'var(--text-primary)' }
  ];

  const categoryBars = [
    { label: 'Technical Depth', value: cats.technical ?? 0 },
    { label: 'Experience & Behavioral', value: cats.behavioral ?? 0 },
    { label: 'Profile & Proof', value: cats.resumeStrength ?? 0 }
  ];

  const displayTargetLabel = pendingTargetLabel || readiness?.activeTargetLabel || 'Readiness Evaluation';

  return (
    <div className="ws-page">
      <header className="ws-header">
        <div>
          <div style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--text-muted)', marginBottom: 4 }}>
            Career Readiness &amp; Preparation
          </div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0, letterSpacing: '-0.025em' }}>
            {displayTargetLabel}
          </h1>
        </div>

        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10, flexWrap: 'wrap' }}>
          <TargetDropdown
            roleProfiles={roleProfiles}
            opportunities={opportunities}
            activeValue={activeSelectValue}
            activeLabel={displayTargetLabel}
            disabled={loading}
            onSelect={(targetType, targetKey) => runEvaluation(targetType, targetKey)}
          />

          <button
            type="button"
            className="cl-btn cl-btn-primary"
            disabled={evaluating || loading || !readiness}
            onClick={() => runEvaluation(readiness.activeTargetType, readiness.activeTargetKey, 'Recalculated from latest profile and skill evidence.')}
          >
            {evaluating ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}
            {evaluating ? 'Syncing...' : 'Recalculate'}
          </button>
        </div>
      </header>

      <div className={`rd-loading-track ${evaluating ? 'active' : ''}`} aria-hidden={!evaluating}>
        <div className="rd-loading-bar" />
      </div>

      {isStale && readiness && (
        <div
          className="dash-notice"
          role="status"
          style={{
            background: 'rgba(245, 158, 11, 0.1)',
            color: '#b45309',
            borderColor: 'rgba(245, 158, 11, 0.35)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap'
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <AlertTriangle size={16} />
            Evidence updated since {formatDateTime(readiness.lastRecalculatedAt)}.
          </span>
          <button
            type="button"
            className="cl-btn"
            disabled={evaluating}
            onClick={() => runEvaluation(readiness.activeTargetType, readiness.activeTargetKey, 'Refreshed readiness evaluation.')}
          >
            Refresh
          </button>
        </div>
      )}

      {statusMessage && (
        <div className="dash-notice" role="status">
          <CheckCircle2 size={15} />
          <span>{statusMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div
          className="dash-notice"
          role="alert"
          style={{
            background: 'rgba(239, 68, 68, 0.1)',
            color: '#dc2626',
            borderColor: 'rgba(239, 68, 68, 0.28)'
          }}
        >
          <ShieldAlert size={15} />
          <span>{errorMessage}</span>
        </div>
      )}

      {loading ? (
        <div className="ws-single-pane" style={{ alignItems: 'center', justifyContent: 'center', minHeight: 320, gap: 12 }}>
          <Loader2 size={28} className="animate-spin" style={{ color: 'var(--text-secondary)' }} />
          <span style={{ fontSize: '0.88rem', color: 'var(--text-secondary)' }}>Evaluating skills and prerequisites...</span>
        </div>
      ) : readiness ? (
        <div ref={scopeRef} className={`rd-scope ${evaluating ? 'rd-switching' : ''}`}>
          <section className="ws-band" aria-label="Visual readiness overview">
            <div className="rd-overview-grid">
              <ReadinessDonut
                score={readiness.overallReadinessScore}
                certaintyLabel={dims.certaintyLabel}
              />

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {dimensionBars.map((bar) => (
                  <div key={bar.label} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem' }}>
                      <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>{bar.label}</span>
                      <span style={{ color: 'var(--text-primary)', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{bar.value}%</span>
                    </div>
                    <div className="rd-meter-track">
                      <div className="rd-meter-fill" style={{ inlineSize: `${bar.value}%`, backgroundColor: bar.color }} />
                    </div>
                  </div>
                ))}

                {readiness.jobMatchScoreComparison !== null && readiness.jobMatchScoreComparison !== undefined && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4, paddingTop: 4, borderTop: '1px solid var(--ws-border-soft)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem' }}>
                      <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>Job Keyword Match (vs {readiness.overallReadinessScore}% Verified Readiness)</span>
                      <span style={{ color: 'var(--text-primary)', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{readiness.jobMatchScoreComparison}%</span>
                    </div>
                    <div className="rd-meter-track">
                      <div className="rd-meter-fill" style={{ inlineSize: `${readiness.jobMatchScoreComparison}%`, backgroundColor: 'var(--ws-pipe-saved)' }} />
                    </div>
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.76rem', marginBottom: 6 }}>
                    <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>Skill Breakdown ({breakdown.length})</span>
                    <span style={{ color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                      {strongCount} strong · {weakCount} weak · {missingCount + conflictedCount} gap
                    </span>
                  </div>
                  <div className="rd-seg-bar" role="img" aria-label={`${strongCount} strong, ${weakCount} weak, ${missingCount + conflictedCount} gaps`}>
                    {strongCount > 0 && <div style={{ width: `${(strongCount / totalReqs) * 100}%`, backgroundColor: STATUS_COLORS.STRONG }} />}
                    {weakCount > 0 && <div style={{ width: `${(weakCount / totalReqs) * 100}%`, backgroundColor: STATUS_COLORS.WEAK }} />}
                    {(missingCount + conflictedCount) > 0 && <div style={{ width: `${((missingCount + conflictedCount) / totalReqs) * 100}%`, backgroundColor: STATUS_COLORS.MISSING }} />}
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {categoryBars.map((cat) => (
                    <div key={cat.label} style={{ display: 'grid', gridTemplateColumns: '132px minmax(0, 1fr) 36px', alignItems: 'center', gap: 8, fontSize: '0.76rem' }}>
                      <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>{cat.label}</span>
                      <div className="rd-meter-track" style={{ blockSize: 5 }}>
                        <div className="rd-meter-fill" style={{ inlineSize: `${cat.value}%`, backgroundColor: 'var(--text-primary)' }} />
                      </div>
                      <span style={{ textAlign: 'end', fontWeight: 700, color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' }}>{cat.value}%</span>
                    </div>
                  ))}
                </div>

                {practiceHooks && (practiceHooks.assessmentRecommendedFor || []).length > 0 && (
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                    Parts 16–17 Practice Queue: <strong style={{ color: 'var(--text-secondary)' }}>{practiceHooks.assessmentRecommendedFor.join(', ')}</strong>
                  </div>
                )}
              </div>
            </div>
          </section>

          <div className="ws-tabs-band">
            <div className="ws-tabs-row" role="tablist" aria-label="Filter requirements">
              <button
                type="button"
                role="tab"
                aria-selected={reqFilter === 'ALL'}
                className={`ws-tab ${reqFilter === 'ALL' ? 'active' : ''}`}
                onClick={() => setReqFilter('ALL')}
              >
                All <span className="ws-tab-count">{breakdown.length}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={reqFilter === 'GAPS'}
                className={`ws-tab ${reqFilter === 'GAPS' ? 'active' : ''}`}
                onClick={() => setReqFilter('GAPS')}
              >
                Gaps <span className="ws-tab-count">{gapCount}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={reqFilter === 'STRONG'}
                className={`ws-tab ${reqFilter === 'STRONG' ? 'active' : ''}`}
                onClick={() => setReqFilter('STRONG')}
              >
                Strong <span className="ws-tab-count">{strongCount}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={reqFilter === 'CONFLICTED'}
                className={`ws-tab ${reqFilter === 'CONFLICTED' ? 'active' : ''}`}
                onClick={() => setReqFilter('CONFLICTED')}
              >
                Conflicted <span className="ws-tab-count">{conflictedCount}</span>
              </button>
            </div>
          </div>

          <div className="ws-split-shell ws-readiness-split">
            <section className="ws-split-primary" aria-label="Target requirements breakdown">
              <div className="ws-pane-block" style={{ paddingBottom: 18 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  <h2 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                    Target Requirements &amp; Evidence
                  </h2>
                  <Link to="/profile" className="cl-btn" style={{ textDecoration: 'none', padding: '5px 10px', fontSize: '0.76rem' }}>
                    <Layers size={13} /> Skill Graph
                  </Link>
                </div>

                {filteredRequirements.length === 0 ? (
                  <div className="ws-subsurface ws-readiness-scroll" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)' }}>
                    No requirements in this filter.
                  </div>
                ) : (
                  <div key={`${readiness.activeTargetKey}:${transitionKey}`} className="ws-readiness-scroll rd-content-reveal">
                    {filteredRequirements.map((req) => {
                      const isExpanded = expandedReq === req.skillName;
                      const confVal = req.studentHasSkill ? Math.max(0, Math.min(100, req.confidenceScore || 0)) : 0;
                      const fillColor = STATUS_COLORS[req.status] || 'var(--text-muted)';

                      return (
                        <div key={req.skillName} className="ws-flat-item" style={{ paddingBlock: 10 }}>
                          <div
                            onClick={() => setExpandedReq(isExpanded ? '' : req.skillName)}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setExpandedReq(isExpanded ? '' : req.skillName);
                              }
                            }}
                            style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, cursor: 'pointer', flexWrap: 'wrap' }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                              <span style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                                {req.skillName}
                              </span>
                              <span className="cl-badge" style={{ ...STATUS_BADGE_STYLE[req.status], fontSize: '0.67rem' }}>
                                {req.status}
                              </span>
                              <span className="cl-tag" style={{ fontSize: '0.67rem' }}>
                                {req.importance === 'MUST_HAVE' ? 'Core' : req.importance === 'IMPORTANT' ? 'Key' : 'Plus'}
                              </span>
                              {(req.blockingPrerequisites || []).length > 0 && (
                                <span className="cl-badge" style={{ ...PRIORITY_BADGE_STYLE.CRITICAL, fontSize: '0.66rem' }}>
                                  Needs {req.blockingPrerequisites[0]}
                                </span>
                              )}
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                              <div className="rd-req-bar-track" title={`Confidence ${confVal}%`}>
                                <div className="rd-meter-fill" style={{ inlineSize: `${confVal}%`, backgroundColor: fillColor }} />
                              </div>
                              <span style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-primary)', width: 34, textAlign: 'end', fontVariantNumeric: 'tabular-nums' }}>
                                {confVal}%
                              </span>
                              <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', width: 42, textAlign: 'end', fontVariantNumeric: 'tabular-nums' }}>
                                {req.studentHasSkill ? `${req.evidenceCount} ev` : '0 ev'}
                              </span>
                              <ChevronDown
                                size={14}
                                style={{
                                  color: 'var(--text-muted)',
                                  transform: isExpanded ? 'rotate(180deg)' : 'none',
                                  transition: 'transform 140ms ease'
                                }}
                              />
                            </div>
                          </div>

                          {isExpanded && (
                            <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px dashed var(--ws-border-soft)', display: 'flex', flexDirection: 'column', gap: 6 }}>
                              <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                                {req.note}
                              </div>
                              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                                <span className="cl-tag">{req.category}</span>
                                <span className="cl-tag">{req.studentHasSkill ? req.evidenceLevel : 'NONE'}</span>
                                {(req.prerequisites || []).length > 0 && (
                                  <span className="cl-tag">Prereqs: {req.prerequisites.join(', ')}</span>
                                )}
                                {req.status !== 'STRONG' && (
                                  <Link
                                    to="/profile"
                                    style={{ marginLeft: 'auto', fontSize: '0.75rem', fontWeight: 600, color: 'var(--accent-status)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 3 }}
                                  >
                                    Add Proof <ArrowUpRight size={13} />
                                  </Link>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>

            <aside className="ws-split-secondary" aria-label="Prioritized preparation roadmap">
              <div className="ws-pane-block" style={{ paddingBottom: 18 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                  <h2 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                    Preparation Roadmap
                  </h2>
                  <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' }}>
                    {completedRoadmapCount}/{roadmap.length} ({roadmapPercent}%)
                  </span>
                </div>

                <div className="rd-meter-track">
                  <div className="rd-meter-fill" style={{ inlineSize: `${roadmapPercent}%`, backgroundColor: 'var(--accent-status)' }} />
                </div>

                {roadmap.length === 0 ? (
                  <div className="ws-subsurface ws-readiness-scroll" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
                    <Sparkles size={18} style={{ color: 'var(--accent-status)' }} />
                    <span style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                      All target requirements already have strong evidence.
                    </span>
                  </div>
                ) : (
                  <div key={`rm:${readiness.activeTargetKey}:${transitionKey}`} className="ws-readiness-scroll rd-content-reveal" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {roadmap.map((step, idx) => {
                      const isBusy = updatingStepKey === step.stepKey;
                      const isEditingNote = editingNoteKey === step.stepKey;
                      const showDetails = expandedStepKey === step.stepKey || (expandedStepKey === '' && idx === 0 && !step.completed);

                      return (
                        <div
                          key={step.stepKey}
                          className="ws-subsurface"
                          style={{
                            opacity: step.status === 'COMPLETED' ? 0.72 : 1,
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 8,
                            padding: '12px 14px',
                            flexShrink: 0
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)' }}>
                                #{step.stepOrder}
                              </span>
                              <span className="cl-badge" style={{ ...PRIORITY_BADGE_STYLE[step.priority] || PRIORITY_BADGE_STYLE.LOW, fontSize: '0.67rem' }}>
                                {step.priority}
                              </span>
                              <span className="cl-tag" style={{ fontSize: '0.67rem' }}>
                                {ACTION_TYPE_LABELS[step.actionType] || step.actionType}
                              </span>
                              <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                                <Clock size={11} /> ~{step.estimatedHours || 8}h
                              </span>
                            </div>

                            <div style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
                              {step.skillName && step.status !== 'COMPLETED' && (
                                <>
                                  <Link
                                    to={`/assessments?targetType=${encodeURIComponent(readiness.activeTargetType || 'ROLE')}&targetKey=${encodeURIComponent(readiness.activeTargetKey || '')}&skill=${encodeURIComponent(step.skillName)}`}
                                    className="cl-btn cl-btn-secondary"
                                    style={{ padding: '3px 8px', fontSize: '0.7rem', textDecoration: 'none' }}
                                  >
                                    Assess
                                  </Link>
                                  <Link
                                    to={`/interviews?targetType=${encodeURIComponent(readiness.activeTargetType || 'ROLE')}&targetKey=${encodeURIComponent(readiness.activeTargetKey || '')}`}
                                    className="cl-btn cl-btn-secondary"
                                    style={{ padding: '3px 8px', fontSize: '0.7rem', textDecoration: 'none' }}
                                  >
                                    Interview
                                  </Link>
                                </>
                              )}
                              {STEP_STATUS_OPTIONS.map((opt) => {
                                const active = step.status === opt.value;
                                return (
                                  <button
                                    key={opt.value}
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleStepUpdate(step.stepKey, { status: opt.value })}
                                    className={`cl-btn ${active ? 'cl-btn-primary' : ''}`}
                                    style={{ padding: '3px 8px', fontSize: '0.71rem' }}
                                  >
                                    {opt.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          <div
                            onClick={() => setExpandedStepKey(showDetails ? '__none__' : step.stepKey)}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setExpandedStepKey(showDetails ? '__none__' : step.stepKey);
                              }
                            }}
                            style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, cursor: 'pointer' }}
                          >
                            <span style={{
                              fontSize: '0.88rem',
                              fontWeight: 700,
                              color: 'var(--text-primary)',
                              textDecoration: step.status === 'COMPLETED' ? 'line-through' : 'none'
                            }}>
                              {formatStepTitle(step.title)}
                            </span>
                            <ChevronDown
                              size={14}
                              style={{
                                flexShrink: 0,
                                color: 'var(--text-muted)',
                                transform: showDetails ? 'rotate(180deg)' : 'none',
                                transition: 'transform 140ms ease'
                              }}
                            />
                          </div>

                          {showDetails && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 7, paddingTop: 4, borderTop: '1px solid var(--ws-border-soft)' }}>
                              {step.projectIdea && (
                                <div style={{
                                  fontSize: '0.77rem',
                                  padding: '7px 9px',
                                  borderRadius: 5,
                                  background: 'var(--ws-split-main-bg)',
                                  border: '1px solid var(--ws-border-soft)',
                                  color: 'var(--text-secondary)'
                                }}>
                                  <span style={{ fontWeight: 700, color: 'var(--text-primary)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                                    <Wrench size={11} /> Build Idea:
                                  </span>{' '}
                                  {step.projectIdea}
                                </div>
                              )}

                              {(step.suggestedResources || []).length > 0 && (
                                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                  {step.suggestedResources.map((resName) => (
                                    <span key={resName} className="cl-tag" style={{ fontSize: '0.7rem' }}>{resName}</span>
                                  ))}
                                </div>
                              )}

                              {step.notes && !isEditingNote && (
                                <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', padding: '5px 8px', borderLeft: '2px solid var(--accent-status)', background: 'var(--ws-split-main-bg)' }}>
                                  {step.notes}
                                </div>
                              )}

                              {isEditingNote && (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                                  <textarea
                                    className="cl-textarea"
                                    rows={2}
                                    value={noteDraft}
                                    placeholder="Add study notes or repo link..."
                                    onChange={(e) => setNoteDraft(e.target.value)}
                                    style={{ fontSize: '0.76rem', padding: '6px 8px' }}
                                  />
                                  <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                                    <button type="button" className="cl-btn" style={{ padding: '3px 8px', fontSize: '0.71rem' }} onClick={() => setEditingNoteKey('')}>
                                      Cancel
                                    </button>
                                    <button type="button" className="cl-btn cl-btn-primary" disabled={isBusy} style={{ padding: '3px 8px', fontSize: '0.71rem' }} onClick={() => handleStepUpdate(step.stepKey, { notes: noteDraft })}>
                                      Save
                                    </button>
                                  </div>
                                </div>
                              )}

                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.72rem' }}>
                                <span style={{ color: step.prerequisitesMet ? 'var(--accent-status)' : '#d97706', fontWeight: 600 }}>
                                  {step.prerequisitesMet ? 'Prereqs met' : `Needs: ${(step.prerequisites || []).join(', ')}`}
                                </span>
                                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                                  <button
                                    type="button"
                                    className="cl-btn cl-btn-ghost"
                                    style={{ padding: '2px 6px', fontSize: '0.71rem' }}
                                    onClick={() => {
                                      if (isEditingNote) {
                                        setEditingNoteKey('');
                                      } else {
                                        setEditingNoteKey(step.stepKey);
                                        setNoteDraft(step.notes || '');
                                      }
                                    }}
                                  >
                                    <FileText size={11} /> {step.notes ? 'Edit Note' : 'Note'}
                                  </button>
                                  {step.status === 'COMPLETED' && (
                                    <Link to="/profile" style={{ fontWeight: 600, color: 'var(--accent-status)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                                      Log proof <ArrowUpRight size={11} />
                                    </Link>
                                  )}
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </aside>
          </div>

          <section className="ws-band" aria-label="Readiness snapshots over time" style={{ borderTop: '1px solid var(--ws-border)', borderBottom: 'none' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 10, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <History size={15} style={{ color: 'var(--text-primary)' }} />
                <h2 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                  Readiness Snapshots Over Time
                </h2>
              </div>
              <SnapshotTrendSparkline snapshots={snapshots} />
            </div>

            {snapshots.length === 0 ? (
              <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', paddingBlock: 8 }}>
                Snapshots record automatically as your readiness evolves.
              </div>
            ) : (
              <div className="ws-snapshots-list">
                {snapshots.map((snap, idx) => {
                  const older = snapshots[idx + 1];
                  const delta = older ? snap.overallReadinessScore - older.overallReadinessScore : null;
                  return (
                    <div
                      key={snap._id || `${snap.recordedAt}-${idx}`}
                      className="ws-flat-item"
                      style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', paddingBlock: 9 }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', minWidth: 0 }}>
                        <span style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--text-primary)', width: 38, fontVariantNumeric: 'tabular-nums' }}>
                          {snap.overallReadinessScore}%
                        </span>
                        {delta !== null && delta !== 0 && (
                          <span
                            className="cl-badge"
                            style={{ ...(delta > 0 ? STATUS_BADGE_STYLE.STRONG : STATUS_BADGE_STYLE.MISSING), fontSize: '0.67rem' }}
                          >
                            {delta > 0 ? `+${delta}%` : `${delta}%`}
                          </span>
                        )}
                        <span className="cl-tag" style={{ fontSize: '0.69rem' }}>
                          {TRIGGER_LABELS[snap.triggerReason] || snap.triggerReason}
                        </span>
                        <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                          {snap.targetLabel} · {snap.coverageScore}% cov · {snap.metRequirementsCount}/{snap.totalRequirementsCount} met · {snap.completedRoadmapSteps}/{snap.totalRoadmapSteps} steps
                        </span>
                      </div>
                      <span style={{ fontSize: '0.73rem', color: 'var(--text-muted)', flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}>
                        {formatDateTime(snap.recordedAt)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      ) : null}
    </div>
  );
};

export default Readiness;

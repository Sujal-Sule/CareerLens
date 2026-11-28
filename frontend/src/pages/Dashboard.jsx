import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bell,
  Briefcase,
  CheckCircle,
  Clock,
  FileUp,
  GitBranch,
  Loader2,
  Plus,
  RefreshCw
} from 'lucide-react';
import AddOpportunityModal from '../components/AddOpportunityModal';
import { DashboardSkeleton } from '../components/Skeletons';
import { API_BASE, formatShortDate } from '../utils/opportunityHelpers';
import {
  getWorkspaceCache,
  invalidateWorkspaceCache,
  isWorkspaceCacheFresh,
  setWorkspaceCache
} from '../utils/workspaceCache';

const Dashboard = () => {
  const navigate = useNavigate();
  const token = localStorage.getItem('token');
  const initialCache = getWorkspaceCache('dashboard', token)?.data || null;

  const [summary, setSummary] = useState(() => initialCache?.summary || null);
  const [profileHeadline, setProfileHeadline] = useState(() => initialCache?.profileHeadline || '');
  const [targetRoles, setTargetRoles] = useState(() => initialCache?.targetRoles || []);
  const [loading, setLoading] = useState(() => !initialCache?.summary);
  const [showAddModal, setShowAddModal] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [statusNotice, setStatusNotice] = useState('');

  const fetchDashboardData = useCallback(async () => {
    try {
      const [sumRes, profRes] = await Promise.all([
        fetch(`${API_BASE}/api/dashboard/summary`, {
          headers: { Authorization: `Bearer ${token}` }
        }),
        fetch(`${API_BASE}/api/profile`, {
          headers: { Authorization: `Bearer ${token}` }
        })
      ]);
      const [sumData, profData] = await Promise.all([sumRes.json(), profRes.json()]);

      const prevCached = getWorkspaceCache('dashboard', token)?.data || {};
      const nextHeadline = profData.success && profData.profile
        ? (profData.profile.headline || '')
        : (prevCached.profileHeadline || '');
      const nextRoles = profData.success && profData.profile
        ? (profData.profile.targetRoles || [])
        : (prevCached.targetRoles || []);
      const nextSummary = sumData.success ? sumData : (prevCached.summary || null);

      if (sumData.success) {
        setSummary(sumData);
      }
      if (profData.success && profData.profile) {
        setProfileHeadline(nextHeadline);
        setTargetRoles(nextRoles);
      }
      if (nextSummary) {
        setWorkspaceCache('dashboard', {
          summary: nextSummary,
          profileHeadline: nextHeadline,
          targetRoles: nextRoles
        }, token);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    const inProgress = initialCache?.summary?.analysisProgress?.inProgressJobs || 0;
    if (isWorkspaceCacheFresh('dashboard', token) && inProgress === 0) {
      return;
    }
    fetchDashboardData();
  }, [fetchDashboardData, token, initialCache]);

  useEffect(() => {
    const inProgress = summary?.analysisProgress?.inProgressJobs || 0;
    if (inProgress === 0) return;
    const interval = setInterval(fetchDashboardData, 3000);
    return () => clearInterval(interval);
  }, [summary, fetchDashboardData]);

  useEffect(() => {
    const handleRealtimeUpdate = () => {
      fetchDashboardData();
    };
    window.addEventListener('careerlens:opportunity_updated', handleRealtimeUpdate);
    window.addEventListener('careerlens:processing_completed', handleRealtimeUpdate);
    window.addEventListener('careerlens:evidence_updated', handleRealtimeUpdate);
    window.addEventListener('careerlens:readiness_updated', handleRealtimeUpdate);
    return () => {
      window.removeEventListener('careerlens:opportunity_updated', handleRealtimeUpdate);
      window.removeEventListener('careerlens:processing_completed', handleRealtimeUpdate);
      window.removeEventListener('careerlens:evidence_updated', handleRealtimeUpdate);
      window.removeEventListener('careerlens:readiness_updated', handleRealtimeUpdate);
    };
  }, [fetchDashboardData]);

  const handleRetryAllFailed = async () => {
    setActionBusy(true);
    try {
      const res = await fetch(`${API_BASE}/api/opportunities/reprocess-failed`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        setStatusNotice(`Queued ${data.queuedCount} failed job(s).`);
        invalidateWorkspaceCache(['dashboard', 'jobs:', 'jobDetail:']);
        await fetchDashboardData();
      }
    } catch (err) {
      console.error(err);
    } finally {
      setActionBusy(false);
    }
  };

  const handleRecomputeStale = async () => {
    setActionBusy(true);
    try {
      const res = await fetch(`${API_BASE}/api/opportunities/recompute-stale`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        setStatusNotice(`Updated ${data.recomputedCount} stale match(es).`);
        invalidateWorkspaceCache(['dashboard', 'jobs:', 'jobDetail:']);
        await fetchDashboardData();
      }
    } catch (err) {
      console.error(err);
    } finally {
      setActionBusy(false);
    }
  };

  const handleRetryResume = async (docId) => {
    setActionBusy(true);
    try {
      const res = await fetch(`${API_BASE}/api/profile/resume/${docId}/reprocess`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        setStatusNotice('Resume extraction re-queued.');
        invalidateWorkspaceCache(['dashboard', 'profile']);
        await fetchDashboardData();
      }
    } catch (err) {
      console.error(err);
    } finally {
      setActionBusy(false);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await fetch(`${API_BASE}/api/dashboard/notifications/read-all`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` }
      });
      invalidateWorkspaceCache(['dashboard']);
      await fetchDashboardData();
    } catch (err) {
      console.error(err);
    }
  };

  const handleNotificationClick = async (notif) => {
    try {
      if (!notif.read) {
        await fetch(`${API_BASE}/api/dashboard/notifications/${notif._id}/read`, {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${token}` }
        });
        invalidateWorkspaceCache(['dashboard']);
      }
      if (notif.actionUrl) {
        navigate(notif.actionUrl);
      } else {
        await fetchDashboardData();
      }
    } catch (err) {
      console.error(err);
    }
  };

  const completeness = summary?.profileCompleteness || {
    score: 0,
    completedCount: 0,
    totalChecks: 7,
    tier: 'EARLY',
    missingSteps: [],
    counts: { skillsTotal: 0, evidenceBackedSkills: 0, projectsCount: 0 }
  };
  const oppSummary = summary?.opportunitySummary || {
    total: 0,
    activeTotal: 0,
    archivedCount: 0,
    byStatus: {},
    byProcessingStatus: {},
    scoreStats: { averageFitScore: null, highestFitScore: null, scoredCount: 0, staleCount: 0 },
    topMatches: [],
    needsAttention: []
  };
  const analysisProgress = summary?.analysisProgress || {
    totalJobs: 0,
    completedJobs: 0,
    inProgressJobs: 0,
    failedJobs: 0,
    completionRate: 0,
    staleMatchesCount: 0,
    failedResumes: [],
    recentRuns: []
  };
  const ecosystem = summary?.ecosystemSummary || {
    readiness: { implemented: false, score: null },
    applications: { trackedCount: 0, pipelineAppliedCount: 0 },
    assessments: { evidenceCount: 0, interviewEvidenceCount: 0, githubEvidenceCount: 0 },
    notifications: { unreadCount: 0, recent: [] }
  };

  if (loading && !summary) {
    return <DashboardSkeleton />;
  }

  const hasActiveAnalysis = analysisProgress.inProgressJobs > 0;
  const readinessReady = Boolean(ecosystem.readiness?.implemented) && !hasActiveAnalysis;
  const jobPipelinePercent =
    analysisProgress.totalJobs > 0
      ? Math.round((analysisProgress.completedJobs / analysisProgress.totalJobs) * 100)
      : 0;
  const skillsTotal = completeness.counts.skillsTotal || 0;
  const evidencedSkills = completeness.counts.evidenceBackedSkills || 0;
  const claimedOnlySkills = Math.max(0, skillsTotal - evidencedSkills);
  const evidenceRatio = skillsTotal > 0 ? Math.round((evidencedSkills / skillsTotal) * 100) : 0;

  const missingSteps = completeness.missingSteps || [];
  const githubInfo = ecosystem.github || {};
  const attentionCount =
    oppSummary.needsAttention.length +
    analysisProgress.failedResumes.length +
    (analysisProgress.staleMatchesCount > 0 ? 1 : 0);
  const hasPriorityIssues = attentionCount > 0 || missingSteps.length > 0;

  const handleConnectGitHub = async () => {
    setActionBusy(true);
    try {
      const res = await fetch(`${API_BASE}/api/github/connect`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success && data.url) {
        window.location.assign(data.url);
        return;
      }
      navigate('/profile?tab=github');
    } catch {
      navigate('/profile?tab=github');
    } finally {
      setActionBusy(false);
    }
  };

  const donutRadius = 57;
  const donutCircumference = 2 * Math.PI * donutRadius;
  const hasSplitGap = evidencedSkills > 0 && claimedOnlySkills > 0;
  const rawEvidencedArc = skillsTotal > 0 ? (evidencedSkills / skillsTotal) * donutCircumference : 0;
  const rawClaimedArc = skillsTotal > 0 ? (claimedOnlySkills / skillsTotal) * donutCircumference : 0;
  const evidencedArc = hasSplitGap ? Math.max(0, rawEvidencedArc - 3) : rawEvidencedArc;
  const claimedArc = hasSplitGap ? Math.max(0, rawClaimedArc - 3) : rawClaimedArc;

  const pipelineStages = [
    { key: 'SAVED', label: 'Saved', count: oppSummary.byStatus.SAVED || 0, color: 'var(--ws-pipe-saved)' },
    { key: 'PREPARING', label: 'Preparing', count: oppSummary.byStatus.PREPARING || 0, color: '#38BDF8' },
    { key: 'APPLIED', label: 'Applied', count: oppSummary.byStatus.APPLIED || 0, color: 'var(--ws-pipe-applied)' },
    { key: 'ASSESSMENT', label: 'Assessment', count: oppSummary.byStatus.ASSESSMENT || 0, color: '#A855F7' },
    { key: 'INTERVIEW', label: 'Interview', count: (oppSummary.byStatus.INTERVIEW || 0) + (oppSummary.byStatus.INTERVIEWING || 0), color: 'var(--ws-pipe-interviewing)' },
    { key: 'OFFER', label: 'Offers', count: oppSummary.byStatus.OFFER || 0, color: 'var(--ws-pipe-offer)' }
  ];
  const pipelineMax = Math.max(1, ...pipelineStages.map((s) => s.count));

  return (
    <div className="dash-page">
      <header className="dash-header">
        <div className="dash-title-group">
          <h1 className="dash-title">Career Overview</h1>
          <p className="dash-subtitle">
            {profileHeadline || 'Readiness, skill evidence & opportunity pipeline'}
          </p>
        </div>

        <div className="dash-actions">
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="dash-btn primary"
          >
            <Plus size={15} aria-hidden="true" /> Add Opportunity
          </button>
          <Link to="/jobs" className="dash-btn">
            <Briefcase size={15} aria-hidden="true" /> Job Inbox ({oppSummary.activeTotal})
          </Link>
          <Link to="/profile" className="dash-btn">
            <FileUp size={15} aria-hidden="true" /> Profile &amp; Resume
          </Link>
          {githubInfo.connected ? (
            <Link to="/profile?tab=github" className="dash-btn">
              <GitBranch size={15} aria-hidden="true" />
              GitHub ({githubInfo.username ? `@${githubInfo.username}` : 'Connected'})
            </Link>
          ) : (
            <button
              type="button"
              onClick={handleConnectGitHub}
              disabled={actionBusy}
              className="dash-btn"
            >
              <GitBranch size={15} aria-hidden="true" />
              Connect GitHub
            </button>
          )}
        </div>
      </header>

      {statusNotice && (
        <div role="status" className="dash-notice">
          <span>{statusNotice}</span>
          <button
            type="button"
            onClick={() => setStatusNotice('')}
            style={{ background: 'none', border: 'none', cursor: 'pointer', fontWeight: 700, color: 'var(--text-primary)', fontSize: '0.75rem' }}
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="dash-workspace-shell">
        <section aria-label="Key career metrics" className="dash-metrics-strip">
          <div className="dash-metric-cell">
            <span className="dash-metric-label">Profile</span>
            <span className="dash-metric-value">{completeness.score}%</span>
            <span className="dash-metric-meta">{completeness.completedCount}/{completeness.totalChecks} checks</span>
          </div>

          <div className="dash-metric-cell">
            <span className="dash-metric-label">Skills</span>
            <span className="dash-metric-value">{skillsTotal}</span>
            <span className="dash-metric-meta">{evidenceRatio}% verified or observed</span>
          </div>

          <div className="dash-metric-cell">
            <span className="dash-metric-label">Evidence-Backed</span>
            <span className="dash-metric-value" style={{ color: 'var(--accent-status)' }}>{evidencedSkills}</span>
            <span className="dash-metric-meta">{claimedOnlySkills} claimed only</span>
          </div>

          <div className="dash-metric-cell">
            <span className="dash-metric-label">Opportunities</span>
            <span className="dash-metric-value">{oppSummary.activeTotal}</span>
            <span className="dash-metric-meta">
              {oppSummary.scoreStats.highestFitScore !== null
                ? `Top fit ${oppSummary.scoreStats.highestFitScore}%`
                : 'No scored roles'}
            </span>
          </div>

          <div className="dash-metric-cell">
            <span className="dash-metric-label">Projects</span>
            <span className="dash-metric-value">{completeness.counts.projectsCount}</span>
            <Link to="/profile?tab=github" className="dash-metric-meta" style={{ textDecoration: 'none', color: 'inherit' }}>
              {githubInfo.connected
                ? `GitHub @${githubInfo.username} · ${githubInfo.totalRepos} repos`
                : `GitHub ${ecosystem.assessments.githubEvidenceCount} · Connect →`}
            </Link>
          </div>
        </section>

        <section aria-label="Readiness and analytics" className="dash-analytics-band">
          <div className="dash-analytics-cell">
            <div className="dash-band-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <h2 className="dash-band-title">Career Readiness</h2>
                {readinessReady ? (
                  <span className="dash-badge ok">
                    <CheckCircle size={12} aria-hidden="true" /> {ecosystem.readiness.score}% Ready
                  </span>
                ) : hasActiveAnalysis ? (
                  <span className="dash-badge warn">
                    <Loader2 size={12} className="animate-spin" aria-hidden="true" /> Analyzing
                  </span>
                ) : (
                  <span className="dash-badge" style={{ background: 'var(--ws-chip-bg)', borderColor: 'var(--ws-chip-border)', color: 'var(--text-secondary)' }}>
                    <Clock size={12} aria-hidden="true" /> Readiness pending
                  </span>
                )}
              </div>
              <Link to="/readiness" className="dash-section-link" style={{ fontSize: '0.76rem' }}>
                {readinessReady ? 'Roadmap' : 'Evaluate'} <ArrowRight size={12} aria-hidden="true" />
              </Link>
            </div>

            <div className="dash-progress-stack">
              <div className="dash-progress-item">
                <div className="dash-progress-meta">
                  <span style={{ color: 'var(--text-secondary)', fontWeight: 500 }}>Profile Completeness</span>
                  <span style={{ color: 'var(--text-primary)', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                    {completeness.score}%
                  </span>
                </div>
                <progress
                  className="dash-native-progress"
                  value={completeness.score}
                  max={100}
                  aria-label="Profile completeness"
                  style={{ '--dash-bar-color': 'var(--ws-pipe-saved)' }}
                />
              </div>

              <div className="dash-progress-item">
                <div className="dash-progress-meta">
                  <span style={{ color: 'var(--text-secondary)', fontWeight: 500 }}>Evidence Coverage</span>
                  <span style={{ color: 'var(--accent-status)', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                    {evidenceRatio}%
                  </span>
                </div>
                <progress
                  className="dash-native-progress"
                  value={evidenceRatio}
                  max={100}
                  aria-label="Skill evidence coverage"
                  style={{ '--dash-bar-color': 'var(--ws-pipe-applied)' }}
                />
              </div>

              <div className="dash-progress-item">
                <div className="dash-progress-meta">
                  <span style={{ color: 'var(--text-secondary)', fontWeight: 500 }}>Job Analysis</span>
                  <span style={{ color: 'var(--text-primary)', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                    {analysisProgress.totalJobs === 0
                      ? '0/0'
                      : `${analysisProgress.completedJobs}/${analysisProgress.totalJobs}`}
                  </span>
                </div>
                <progress
                  className="dash-native-progress"
                  value={hasActiveAnalysis ? undefined : jobPipelinePercent}
                  max={100}
                  aria-label="Job analysis completion"
                  style={{ '--dash-bar-color': analysisProgress.failedJobs > 0 ? 'var(--ws-warn-bar)' : 'var(--ws-pipe-offer)' }}
                />
              </div>
            </div>

            {readinessReady ? (
              <p style={{ fontSize: '0.73rem', color: 'var(--text-muted)', marginTop: 'auto' }}>
                {ecosystem.readiness.activeTargetLabel
                  ? `${ecosystem.readiness.activeTargetLabel} · ${ecosystem.readiness.completedRoadmapCount || 0}/${ecosystem.readiness.roadmapCount || 0} roadmap steps done.`
                  : `${ecosystem.readiness.completedRoadmapCount || 0}/${ecosystem.readiness.roadmapCount || 0} roadmap steps done.`}
              </p>
            ) : (
              <p style={{ fontSize: '0.73rem', color: 'var(--text-muted)', marginTop: 'auto' }}>
                {hasActiveAnalysis
                  ? `${analysisProgress.inProgressJobs} job analysis run(s) currently active.`
                  : 'Open Readiness & Roadmap to run your target-role evaluation.'}
              </p>
            )}
          </div>

          <div className="dash-analytics-cell">
            <div className="dash-band-head">
              <h2 className="dash-band-title">Skill Evidence</h2>
              <Link to="/profile" className="dash-section-link" style={{ fontSize: '0.76rem' }}>
                Inspect <ArrowRight size={12} aria-hidden="true" />
              </Link>
            </div>

            <div className="dash-donut-layout" style={{ marginBlock: 'auto' }}>
              <div className="dash-donut-shell">
                <svg
                  viewBox="0 0 152 152"
                  className="dash-donut-svg"
                  role="img"
                  aria-label={`${evidencedSkills} evidence-backed skills and ${claimedOnlySkills} claimed skills out of ${skillsTotal} total`}
                >
                  <circle
                    cx="76"
                    cy="76"
                    r={donutRadius}
                    fill="none"
                    stroke="var(--ws-track-bg)"
                    strokeWidth="17"
                  />
                  {skillsTotal > 0 && claimedOnlySkills > 0 && (
                    <circle
                      cx="76"
                      cy="76"
                      r={donutRadius}
                      fill="none"
                      stroke="var(--ws-donut-warn)"
                      strokeWidth="17"
                      strokeDasharray={`${claimedArc} ${donutCircumference}`}
                      strokeDashoffset={-rawEvidencedArc}
                    />
                  )}
                  {skillsTotal > 0 && evidencedSkills > 0 && (
                    <circle
                      cx="76"
                      cy="76"
                      r={donutRadius}
                      fill="none"
                      stroke="var(--ws-donut-accent)"
                      strokeWidth="17"
                      strokeDasharray={`${evidencedArc} ${donutCircumference}`}
                      strokeDashoffset="0"
                    />
                  )}
                </svg>
                <div className="dash-donut-center" aria-hidden="true">
                  <span style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1.05, fontVariantNumeric: 'tabular-nums' }}>
                    {evidenceRatio}%
                  </span>
                  <span style={{ fontSize: '0.64rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em', marginTop: '2px' }}>
                    evidenced
                  </span>
                </div>
              </div>

              <div className="dash-donut-legend">
                <div className="dash-legend-row">
                  <span className="dash-legend-key">
                    <span className="dash-legend-dot" style={{ backgroundColor: 'var(--ws-donut-accent)' }} />
                    Evidence-backed
                  </span>
                  <strong style={{ fontVariantNumeric: 'tabular-nums', color: 'var(--text-primary)' }}>{evidencedSkills}</strong>
                </div>
                <div className="dash-legend-row">
                  <span className="dash-legend-key">
                    <span className="dash-legend-dot" style={{ backgroundColor: 'var(--ws-donut-warn)' }} />
                    Claimed only
                  </span>
                  <strong style={{ fontVariantNumeric: 'tabular-nums', color: 'var(--text-primary)' }}>{claimedOnlySkills}</strong>
                </div>
                <div className="dash-legend-row" style={{ paddingTop: '8px', borderTop: '1px solid var(--ws-border-soft)' }}>
                  <span className="dash-legend-key" style={{ color: 'var(--text-muted)' }}>Total indexed</span>
                  <strong style={{ fontVariantNumeric: 'tabular-nums', color: 'var(--text-primary)' }}>{skillsTotal}</strong>
                </div>
              </div>
            </div>
          </div>

          <div className="dash-analytics-cell">
            <div className="dash-band-head">
              <h2 className="dash-band-title">Application Pipeline</h2>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Link to="/jobs?view=board" className="dash-section-link" style={{ fontSize: '0.75rem' }}>
                  Board View &rarr;
                </Link>
                <span className="dash-section-meta" style={{ fontSize: '0.75rem', fontVariantNumeric: 'tabular-nums' }}>
                  {oppSummary.scoreStats.averageFitScore !== null
                    ? `Avg ${oppSummary.scoreStats.averageFitScore}% fit`
                    : `${oppSummary.activeTotal} tracked`}
                </span>
              </div>
            </div>

            <div
              className="dash-pipe-list"
              style={{ marginBlock: 'auto' }}
              role="img"
              aria-label={`Saved ${oppSummary.byStatus.SAVED || 0}, Applied ${oppSummary.byStatus.APPLIED || 0}, Interviewing ${oppSummary.byStatus.INTERVIEWING || 0}, Offers ${oppSummary.byStatus.OFFER || 0}`}
            >
              {pipelineStages.map((stage) => {
                const barPct = stage.count === 0 ? 0 : Math.max(10, Math.round((stage.count / pipelineMax) * 100));
                return (
                  <div key={stage.key} className="dash-pipe-row">
                    <span className="dash-pipe-label">{stage.label}</span>
                    <div className="dash-pipe-track" aria-hidden="true">
                      <div
                        className="dash-pipe-fill"
                        style={{
                          width: `${barPct}%`,
                          backgroundColor: stage.color
                        }}
                      />
                    </div>
                    <span className="dash-pipe-count">{stage.count}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {hasPriorityIssues && (
          <section aria-labelledby="heading-priority" className="dash-attention-band">
            <div className="dash-section-header">
              <h2 id="heading-priority" className="dash-section-title">
                <AlertTriangle size={15} color="var(--status-warn-text)" aria-hidden="true" />
                Attention ({attentionCount + missingSteps.length})
              </h2>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                {oppSummary.byProcessingStatus.FAILED > 0 && (
                  <button
                    type="button"
                    onClick={handleRetryAllFailed}
                    disabled={actionBusy}
                    className="dash-btn compact"
                    style={{ background: 'var(--status-error-bg)', borderColor: 'var(--status-error-border)', color: 'var(--status-error-text)' }}
                  >
                    <RefreshCw size={12} className={actionBusy ? 'animate-spin' : ''} aria-hidden="true" /> Retry Failed
                  </button>
                )}
                {analysisProgress.staleMatchesCount > 0 && (
                  <button
                    type="button"
                    onClick={handleRecomputeStale}
                    disabled={actionBusy}
                    className="dash-btn compact"
                  >
                    <RefreshCw size={12} aria-hidden="true" /> Refresh Stale ({analysisProgress.staleMatchesCount})
                  </button>
                )}
                {(oppSummary.needsAttention.length > 0 || analysisProgress.staleMatchesCount > 0) && (
                  <Link to="/jobs?attention=true" className="dash-btn compact">
                    View Inbox
                  </Link>
                )}
              </div>
            </div>

            <div className="dash-alert-surface">
              {analysisProgress.failedResumes.map((doc) => (
                <div key={doc._id} className="dash-alert-row">
                  <div className="dash-alert-lead">
                    <AlertTriangle size={14} className="dash-alert-icon" aria-hidden="true" />
                    <div style={{ minInlineSize: 0 }}>
                      <div className="dash-alert-title" style={{ color: 'var(--status-error-text)' }}>Resume failed: {doc.fileName}</div>
                      <div className="dash-alert-desc">{doc.errorDetail}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRetryResume(doc._id)}
                    disabled={actionBusy}
                    className="dash-btn compact"
                  >
                    Retry
                  </button>
                </div>
              ))}

              {oppSummary.needsAttention.slice(0, 3).map((item) => (
                <div key={item._id} className="dash-alert-row">
                  <div className="dash-alert-lead">
                    <AlertTriangle size={14} className="dash-alert-icon" aria-hidden="true" />
                    <div style={{ minInlineSize: 0 }}>
                      <div className="dash-alert-title">
                        {item.title} {item.company ? `• ${item.company}` : ''}
                      </div>
                      <div className="dash-alert-desc" style={{ color: item.isFailed ? 'var(--status-error-text)' : 'var(--status-warn-text)' }}>
                        {item.isFailed ? 'Extraction failed' : item.reason}
                      </div>
                    </div>
                  </div>
                  <Link to={`/jobs/${item._id}?fix=1`} className="dash-btn compact">
                    Fix <ArrowRight size={12} aria-hidden="true" />
                  </Link>
                </div>
              ))}

              {missingSteps.slice(0, 2).map((step) => (
                <div key={step.key} className="dash-alert-row">
                  <div className="dash-alert-lead">
                    <Clock size={14} className="dash-alert-icon" aria-hidden="true" />
                    <div className="dash-alert-title">{step.label}</div>
                  </div>
                  <Link to={step.actionPath} className="dash-section-link" style={{ fontSize: '0.78rem' }}>
                    Complete <ArrowRight size={12} aria-hidden="true" />
                  </Link>
                </div>
              ))}
            </div>
          </section>
        )}

        <div className="dash-split-shell">
          <div className="dash-split-main">
            <section aria-labelledby="heading-matches" className="dash-pane-block" style={{ flex: 1 }}>
              <div className="dash-section-header">
                <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                  <h2 id="heading-matches" className="dash-section-title">
                    Opportunity Matches
                  </h2>
                  {!hasPriorityIssues && (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.74rem', color: 'var(--status-success-text)', fontWeight: 500 }}>
                      <CheckCircle size={12} aria-hidden="true" /> All analyses up to date
                    </span>
                  )}
                </div>

                <Link to="/jobs" className="dash-section-link">
                  Job Inbox <ArrowRight size={13} aria-hidden="true" />
                </Link>
              </div>

              {oppSummary.topMatches.length === 0 ? (
                <div style={{ paddingBlock: '18px', display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '10px' }}>
                  <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                    Add a job description to see compatibility scores.
                  </p>
                  <button type="button" onClick={() => setShowAddModal(true)} className="dash-btn primary compact">
                    <Plus size={14} aria-hidden="true" /> Add Opportunity
                  </button>
                </div>
              ) : (
                <div className="dash-flat-list">
                  {oppSummary.topMatches.map((matchOpp) => (
                    <Link key={matchOpp._id} to={`/jobs/${matchOpp._id}`} className="dash-flat-row">
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minInlineSize: 0 }}>
                        <div className="cl-monogram" style={{ inlineSize: '32px', blockSize: '32px', fontSize: '0.72rem', background: 'var(--ws-chip-bg)', borderColor: 'var(--ws-chip-border)' }}>
                          {(matchOpp.company || matchOpp.title || 'JB').substring(0, 2).toUpperCase()}
                        </div>
                        <div style={{ minInlineSize: 0 }}>
                          <div className="dash-row-title">{matchOpp.title}</div>
                          <div className="dash-row-sub">
                            <span>{matchOpp.company}</span>
                            <span>&bull;</span>
                            <span>{matchOpp.strengthCount} matched / {matchOpp.gapCount} gaps</span>
                          </div>
                        </div>
                      </div>

                      <div className="dash-row-right">
                        <span className="dash-badge" style={{ background: 'var(--ws-chip-bg)', borderColor: 'var(--ws-chip-border)', color: 'var(--text-secondary)' }}>
                          {matchOpp.status}
                        </span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minInlineSize: '96px', justifyContent: 'flex-end' }}>
                          <div className="dash-progress-track" style={{ inlineSize: '48px', blockSize: '6px', background: 'var(--ws-track-bg)' }} aria-hidden="true">
                            <div
                              className="dash-progress-fill"
                              style={{
                                width: `${Math.min(100, Math.max(4, matchOpp.matchScore || 0))}%`,
                                backgroundColor: matchOpp.matchScore >= 70 ? 'var(--ws-donut-accent)' : 'var(--ws-bar-muted)'
                              }}
                            />
                          </div>
                          <span
                            style={{
                              fontSize: '0.88rem',
                              fontWeight: 700,
                              fontVariantNumeric: 'tabular-nums',
                              color: matchOpp.matchScore >= 70 ? 'var(--accent-status)' : 'var(--text-primary)',
                              minInlineSize: '36px',
                              textAlign: 'end'
                            }}
                          >
                            {matchOpp.matchScore}%
                          </span>
                        </div>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </section>

            <section aria-labelledby="heading-roles" className="dash-pane-block">
              <div className="dash-section-header">
                <h2 id="heading-roles" className="dash-section-title" style={{ fontSize: '0.84rem' }}>Target Roles</h2>
                <Link to="/profile" className="dash-section-link" style={{ fontSize: '0.76rem' }}>Edit</Link>
              </div>

              {targetRoles.length > 0 ? (
                <div className="dash-tags">
                  {targetRoles.map((role, idx) => (
                    <span key={idx} className="dash-tag" style={{ background: 'var(--ws-chip-bg)', borderColor: 'var(--ws-chip-border)', color: 'var(--text-primary)' }}>
                      {role}
                    </span>
                  ))}
                </div>
              ) : (
                <Link to="/profile" className="dash-section-link" style={{ fontSize: '0.8rem' }}>
                  + Add target roles in Profile
                </Link>
              )}
            </section>
          </div>

          <aside aria-label="Recent activity and notifications" className="dash-split-rail">
            <section aria-labelledby="heading-activity" className="dash-pane-block">
              <div className="dash-section-header">
                <h2 id="heading-activity" className="dash-section-title">
                  <Activity size={15} color="var(--text-muted)" aria-hidden="true" /> Recent Activity
                </h2>
                <span className="dash-section-meta" style={{ fontSize: '0.75rem' }}>
                  {analysisProgress.recentRuns.length} runs
                </span>
              </div>

              {analysisProgress.recentRuns.length > 0 ? (
                <ul className="dash-flat-timeline">
                  {analysisProgress.recentRuns.slice(0, 5).map((run) => {
                    const targetPath =
                      run.targetEntity?.entityModel === 'Opportunity' && run.targetEntity?.entityId
                        ? `/jobs/${run.targetEntity.entityId}`
                        : '/profile';
                    return (
                      <li key={run._id} className="dash-flat-timeline-item">
                        <Link to={targetPath} className="dash-timeline-link">
                          <div style={{ paddingTop: '2px', flexShrink: 0 }}>
                            {run.status === 'COMPLETED' ? (
                              <CheckCircle size={14} color="var(--accent-status)" aria-hidden="true" />
                            ) : run.status === 'FAILED' ? (
                              <AlertTriangle size={14} color="var(--status-error-text)" aria-hidden="true" />
                            ) : (
                              <Loader2 size={14} className="animate-spin" color="var(--text-primary)" aria-hidden="true" />
                            )}
                          </div>
                          <div style={{ minInlineSize: 0, flex: 1 }}>
                            <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {run.targetLabel || run.taskType}
                            </div>
                            <div style={{ fontSize: '0.73rem', color: run.errorDetail ? 'var(--status-error-text)' : 'var(--text-muted)', marginTop: '2px' }}>
                              {run.errorDetail || `${run.taskType.replace(/_/g, ' ').toLowerCase()} • ${formatShortDate(run.createdAt)}`}
                            </div>
                          </div>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p style={{ fontSize: '0.8125rem', color: 'var(--text-muted)' }}>
                  No recent activity yet.
                </p>
              )}
            </section>

            {ecosystem.notifications.recent && ecosystem.notifications.recent.length > 0 && (
              <section aria-labelledby="heading-notifications" className="dash-pane-block">
                <div className="dash-section-header">
                  <h2 id="heading-notifications" className="dash-section-title">
                    <Bell size={15} color="var(--text-muted)" aria-hidden="true" /> Notifications
                    {ecosystem.notifications.unreadCount > 0 && (
                      <span className="dash-badge warn">{ecosystem.notifications.unreadCount}</span>
                    )}
                  </h2>
                  {ecosystem.notifications.unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={handleMarkAllRead}
                      className="dash-section-link"
                      style={{ fontSize: '0.75rem' }}
                    >
                      Mark read
                    </button>
                  )}
                </div>

                <div className="dash-flat-list">
                  {ecosystem.notifications.recent.slice(0, 3).map((notif) => (
                    <button
                      key={notif._id}
                      type="button"
                      onClick={() => handleNotificationClick(notif)}
                      className="dash-flat-row"
                      style={{
                        width: '100%',
                        border: 'none',
                        borderBlockEnd: '1px solid var(--ws-border-soft)',
                        background: notif.read ? 'transparent' : 'var(--bg-contrast)',
                        paddingInline: notif.read ? '0px' : '10px',
                        marginInline: notif.read ? '0px' : '-4px',
                        borderRadius: notif.read ? 0 : '4px',
                        borderInlineStart: notif.read ? 'none' : '3px solid var(--ws-warn-bar)',
                        textAlign: 'start',
                        cursor: 'pointer'
                      }}
                    >
                      <div style={{ minInlineSize: 0, flex: 1 }}>
                        <div style={{ fontSize: '0.8rem', fontWeight: 600, color: notif.type === 'PROCESSING_FAILED' ? 'var(--status-error-text)' : 'var(--text-primary)' }}>
                          {notif.title}
                        </div>
                        <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                          {formatShortDate(notif.createdAt)}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </aside>
        </div>
      </div>

      <AddOpportunityModal
        isOpen={showAddModal}
        onClose={() => setShowAddModal(false)}
        onIngested={() => {
          invalidateWorkspaceCache(['dashboard', 'jobs:', 'jobDetail:']);
          fetchDashboardData();
        }}
      />
    </div>
  );
};

export default Dashboard;

import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Briefcase,
  CheckCircle2,
  Compass,
  ExternalLink,
  Globe,
  Info,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  TrendingUp
} from 'lucide-react';
import { API_BASE, formatShortDate, formatSourceLabel } from '../utils/opportunityHelpers';

const TABS = [
  { id: 'discovery', label: 'Job Discovery', icon: Globe },
  { id: 'market', label: 'Market Intelligence', icon: TrendingUp },
  { id: 'analytics', label: 'Progress Analytics', icon: BarChart3 }
];

const Intelligence = () => {
  const token = localStorage.getItem('token');
  const [activeTab, setActiveTab] = useState('discovery');

  const [search, setSearch] = useState('');
  const [remoteOnly, setRemoteOnly] = useState(false);
  const [discoveredJobs, setDiscoveredJobs] = useState([]);
  const [discoveryBasis, setDiscoveryBasis] = useState(null);
  const [importingId, setImportingId] = useState('');
  const [refreshingFeeds, setRefreshingFeeds] = useState(false);

  const [marketData, setMarketData] = useState(null);
  const [analytics, setAnalytics] = useState(null);

  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');

  const loadTabData = useCallback(async () => {
    setLoading(true);
    try {
      if (activeTab === 'discovery') {
        const qs = new URLSearchParams();
        if (search.trim()) qs.set('search', search.trim());
        if (remoteOnly) qs.set('remoteOnly', 'true');
        const res = await fetch(`${API_BASE}/api/intelligence/discovery?${qs.toString()}`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        const data = await res.json();
        if (res.ok && data.success) {
          setDiscoveredJobs(data.jobs || []);
          setDiscoveryBasis(data.dataBasis || null);
        }
      } else if (activeTab === 'market') {
        const res = await fetch(`${API_BASE}/api/intelligence/market`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        const data = await res.json();
        if (res.ok && data.success) {
          setMarketData(data);
        }
      } else if (activeTab === 'analytics') {
        const res = await fetch(`${API_BASE}/api/intelligence/analytics`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        const data = await res.json();
        if (res.ok && data.success) {
          setAnalytics(data.analytics || null);
        }
      }
    } catch {} finally {
      setLoading(false);
    }
  }, [token, activeTab, search, remoteOnly]);

  useEffect(() => {
    loadTabData();
  }, [loadTabData]);

  const handleRefreshDiscovery = async () => {
    setRefreshingFeeds(true);
    setNotice('');
    try {
      const res = await fetch(`${API_BASE}/api/intelligence/discovery/refresh`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setDiscoveredJobs(data.jobs || []);
        setDiscoveryBasis(data.dataBasis || null);
        setNotice(`Refreshed public discovery feeds (${data.refreshStats?.upserted || 0} normalized postings checked).`);
      }
    } catch {} finally {
      setRefreshingFeeds(false);
    }
  };

  const handleImportToInbox = async (jobId) => {
    setImportingId(jobId);
    setNotice('');
    try {
      const res = await fetch(`${API_BASE}/api/intelligence/discovery/${jobId}/import`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setNotice(data.isDuplicate ? 'Opportunity already exists in your Job Inbox.' : `Imported "${data.opportunity?.title}" into your Job Inbox for full matching.`);
        await loadTabData();
      }
    } catch {} finally {
      setImportingId('');
    }
  };

  return (
    <div className="ws-page">
      <header className="ws-header">
        <div className="cl-header-copy">
          <span className="cl-kicker">Market &amp; Growth Intelligence</span>
          <h1 className="cl-title">Discovery, Market Signals &amp; Analytics</h1>
          <p className="cl-subtitle">
            Discover matching roles from permitted public feeds, inspect aggregated skill demand, and track verified progress.
          </p>
        </div>

        <div className="cl-header-actions">
          {activeTab === 'discovery' && (
            <button
              type="button"
              onClick={handleRefreshDiscovery}
              disabled={refreshingFeeds}
              className="cl-btn cl-btn-primary"
            >
              <RefreshCw size={14} className={refreshingFeeds ? 'animate-spin' : ''} />
              {refreshingFeeds ? 'Refreshing Feeds...' : 'Refresh Public Feeds'}
            </button>
          )}
        </div>
      </header>

      <div className="ws-tabs-band">
        <div className="ws-tabs-row" role="tablist">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`ws-tab ${active ? 'active' : ''}`}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <Icon size={14} />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {notice && (
        <div className="ws-band">
          <div className="dash-notice" role="status">
            <CheckCircle2 size={15} />
            <span>{notice}</span>
          </div>
        </div>
      )}

      {activeTab === 'discovery' && (
        <div className="ws-single-pane" style={{ gap: '16px' }}>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ position: 'relative', flex: 1, minWidth: '220px' }}>
              <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input
                type="text"
                className="cl-input"
                style={{ paddingLeft: '32px' }}
                placeholder="Filter discovered jobs by title, company, or skill..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.8rem', color: 'var(--text-primary)', cursor: 'pointer' }}>
              <input type="checkbox" checked={remoteOnly} onChange={(e) => setRemoteOnly(e.target.checked)} />
              Remote Only
            </label>
          </div>

          {discoveryBasis && (
            <div className="ws-subsurface" style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Info size={14} color="var(--accent-status)" />
                <strong>Data Basis ({discoveryBasis.sampleSize} roles):</strong> {discoveryBasis.scopeDisclaimer}
              </span>
              <span style={{ color: 'var(--text-muted)' }}>
                Sources: {(discoveryBasis.providers || []).length > 0
                  ? discoveryBasis.providers.map((p) => `${p.name} (${p.count})`).join(', ')
                  : 'None available'}
                {discoveryBasis.lastUpdatedAt ? ` • Updated ${formatShortDate(discoveryBasis.lastUpdatedAt)}` : ''}
              </span>
            </div>
          )}

          {loading ? (
            <div className="ws-subsurface">Loading discovered opportunities...</div>
          ) : discoveredJobs.length === 0 ? (
            <div className="ws-subsurface">No public job postings available right now or matching your current filter. Click Refresh Public Feeds to try again.</div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(330px, 1fr))', gap: '12px' }}>
              {discoveredJobs.map((job) => (
                <div key={job._id} className="ws-subsurface" style={{ display: 'flex', flexDirection: 'column', gap: '10px', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                      <div>
                        <div style={{ fontSize: '0.94rem', fontWeight: 700, color: 'var(--text-primary)' }}>{job.title}</div>
                        <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)' }}>{job.company}</div>
                      </div>
                      <span style={{ fontSize: '0.95rem', fontWeight: 800, color: job.fitScore >= 65 ? 'var(--accent-status)' : 'var(--text-primary)' }}>
                        {job.fitScore}% Fit
                      </span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                        <MapPin size={11} /> {job.location}
                      </span>
                      <span className="cl-badge cl-badge-neutral">{job.provider}</span>
                      <span>{job.jobType}</span>
                    </div>

                    <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                      {job.recommendationBasis}
                    </div>

                    {job.skills?.length > 0 && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                        {job.skills.slice(0, 7).map((sk) => {
                          const isMatch = (job.matchedSkills || []).includes(sk);
                          return (
                            <span
                              key={sk}
                              className={`cl-badge ${isMatch ? 'cl-badge-success' : 'cl-badge-neutral'}`}
                              style={{ fontSize: '0.66rem' }}
                            >
                              {sk}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '8px', borderTop: '1px solid var(--line-subtle)' }}>
                    <a href={job.url} target="_blank" rel="noopener noreferrer" className="dash-text-link" style={{ fontSize: '0.74rem' }}>
                      Source Link <ExternalLink size={11} />
                    </a>
                    {job.alreadyInInbox ? (
                      <Link to="/jobs" className="cl-btn cl-btn-xs cl-btn-secondary" style={{ textDecoration: 'none' }}>
                        Saved in Inbox
                      </Link>
                    ) : (
                      <button
                        type="button"
                        disabled={importingId === job._id}
                        onClick={() => handleImportToInbox(job._id)}
                        className="cl-btn cl-btn-xs cl-btn-primary"
                      >
                        <Plus size={12} />
                        {importingId === job._id ? 'Importing...' : 'Save to Job Inbox'}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'market' && (
        <div className="ws-single-pane" style={{ gap: '16px' }}>
          {loading || !marketData ? (
            <div className="ws-subsurface">Aggregating skill demand across job postings...</div>
          ) : (
            <>
              <div className="ws-subsurface" style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Info size={14} color="var(--accent-status)" />
                  <strong>Dataset Coverage ({marketData.dataBasis?.totalJobsAnalyzed} jobs):</strong> {marketData.dataBasis?.scopeDisclaimer}
                </span>
                <span style={{ color: 'var(--text-muted)' }}>
                  Public Feeds: {marketData.dataBasis?.discoveredFeedJobs} • Your Inbox: {marketData.dataBasis?.savedInboxJobs} • Updated {formatShortDate(marketData.dataBasis?.lastUpdatedAt)}
                </span>
              </div>

              <div className="ws-pane-block">
                <div className="cl-section-header">
                  <h2 className="cl-section-title">
                    <TrendingUp size={16} color="var(--accent-status)" />
                    Aggregated Skill Demand vs. Your Profile &amp; Roadmap
                  </h2>
                  {marketData.targetRoleContext && (
                    <span className="cl-badge cl-badge-neutral">Target: {marketData.targetRoleContext}</span>
                  )}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {(marketData.skillsDemand || []).map((item) => (
                    <div key={item.skillName} className="ws-subsurface" style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 700, fontSize: '0.86rem', color: 'var(--text-primary)' }}>{item.skillName}</span>
                          <span className={`cl-badge ${item.studentHasEvidence ? 'cl-badge-success' : 'cl-badge-warn'}`} style={{ fontSize: '0.66rem' }}>
                            {item.studentHasEvidence ? `Your Confidence: ${item.studentConfidence}%` : 'Missing Evidence'}
                          </span>
                          {item.inRoadmap && (
                            <span className="cl-badge cl-badge-error" style={{ fontSize: '0.66rem' }}>
                              Roadmap Gap Priority
                            </span>
                          )}
                        </div>
                        <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
                          {item.demandCount} jobs ({item.demandPercent}%)
                        </span>
                      </div>

                      <div className="cl-skill-meter">
                        <div
                          className={`cl-skill-meter-fill ${item.studentHasEvidence ? 'strong' : 'weak'}`}
                          style={{ width: `${Math.max(4, item.demandPercent)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {activeTab === 'analytics' && (
        <div className="ws-single-pane" style={{ gap: '16px' }}>
          {loading || !analytics ? (
            <div className="ws-subsurface">Computing historical analytics...</div>
          ) : (
            <>
              <section className="ws-metrics-strip">
                <div className="ws-metric-cell">
                  <span className="cl-metric-label">Evidence Records</span>
                  <span className="cl-metric-value">{analytics.overview?.totalEvidenceRecords || 0}</span>
                </div>
                <div className="ws-metric-cell">
                  <span className="cl-metric-label">Tracked Opportunities</span>
                  <span className="cl-metric-value">{analytics.overview?.totalOpportunities || 0}</span>
                </div>
                <div className="ws-metric-cell">
                  <span className="cl-metric-label">Roadmap Progress</span>
                  <span className="cl-metric-value" style={{ color: 'var(--accent-status)' }}>
                    {analytics.roadmapProgress?.completionPercent || 0}%
                  </span>
                </div>
                <div className="ws-metric-cell">
                  <span className="cl-metric-label">Assessments / Interviews</span>
                  <span className="cl-metric-value">
                    {analytics.overview?.assessmentsCompleted || 0} / {analytics.overview?.interviewsCompleted || 0}
                  </span>
                </div>
              </section>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '14px' }}>
                <div className="ws-pane-block">
                  <h3 className="cl-section-title">
                    <Briefcase size={15} color="var(--accent-status)" />
                    Application Funnel
                  </h3>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {(analytics.applicationFunnel || []).map((f) => {
                      const maxC = Math.max(1, ...(analytics.applicationFunnel || []).map((x) => x.count));
                      return (
                        <div key={f.stage} style={{ display: 'grid', gridTemplateColumns: '95px 1fr 32px', alignItems: 'center', gap: '8px', fontSize: '0.76rem' }}>
                          <span style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>{f.stage}</span>
                          <div className="cl-skill-meter" style={{ height: '7px' }}>
                            <div className="cl-skill-meter-fill strong" style={{ width: `${(f.count / maxC) * 100}%` }} />
                          </div>
                          <span style={{ textAlign: 'right', fontWeight: 700, color: 'var(--text-primary)' }}>{f.count}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="ws-pane-block">
                  <h3 className="cl-section-title">
                    <Activity size={15} color="var(--accent-status)" />
                    Evidence Growth by Source
                  </h3>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '6px' }}>
                    {Object.entries(analytics.evidenceBySource || {}).map(([src, cnt]) => (
                      <div key={src} className="ws-subsurface" style={{ padding: '6px 10px', fontSize: '0.76rem' }}>
                        <strong>{src}:</strong> {cnt}
                      </div>
                    ))}
                  </div>
                  <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                    Kinds — Claimed: {analytics.evidenceByKind?.CLAIMED || 0} • Observed: {analytics.evidenceByKind?.OBSERVED || 0} • Demonstrated: {analytics.evidenceByKind?.DEMONSTRATED || 0}
                  </div>
                </div>

                <div className="ws-pane-block">
                  <h3 className="cl-section-title">
                    <Compass size={15} color="var(--accent-status)" />
                    Readiness Snapshot History
                  </h3>
                  {(analytics.readinessHistory || []).length === 0 ? (
                    <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>No readiness snapshots recorded yet.</span>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      {analytics.readinessHistory.slice(-6).map((snap, i) => (
                        <div key={i} className="ws-subsurface" style={{ padding: '7px 10px', display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem' }}>
                          <span>{snap.date} — {snap.targetLabel}</span>
                          <strong style={{ color: 'var(--accent-status)' }}>{snap.readinessScore}%</strong>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="ws-pane-block">
                  <h3 className="cl-section-title">Source Effectiveness &amp; Recurring Gaps</h3>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {(analytics.sourceEffectiveness || []).map((se) => (
                      <div key={se.source} className="ws-subsurface" style={{ padding: '6px 10px', display: 'flex', justifyContent: 'space-between', fontSize: '0.74rem' }}>
                        <span>{formatSourceLabel(se.source)} ({se.totalJobs} jobs)</span>
                        <strong>Avg Match: {se.avgMatchScore}%</strong>
                      </div>
                    ))}
                  </div>
                  {(analytics.recurringGaps || []).length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', marginTop: '6px' }}>
                      {analytics.recurringGaps.slice(0, 6).map((g) => (
                        <span key={g.skillName} className="cl-badge cl-badge-warn" style={{ fontSize: '0.68rem' }}>
                          {g.skillName} ({g.occurrences}×)
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};

export default Intelligence;

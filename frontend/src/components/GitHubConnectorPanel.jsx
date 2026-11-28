import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Code,
  ExternalLink,
  GitBranch,
  GitCommit,
  GitFork,
  GitPullRequest,
  KeyRound,
  Link2Off,
  Lock,
  RefreshCw,
  Search,
  ShieldCheck,
  Star,
  Webhook,
  Zap
} from 'lucide-react';
import { API_BASE } from '../utils/opportunityHelpers';
import PaginationControls from './PaginationControls';

const REPOS_PER_PAGE = 5;

const formatRelativeOrDate = (val) => {
  if (!val) return 'Never';
  const date = new Date(val);
  if (Number.isNaN(date.getTime())) return 'N/A';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
};

const renderContributionBadge = (repo) => {
  const role = repo.contributionRole;
  if (role === 'AUTHORED_OWNER') {
    return (
      <span className="cl-badge cl-badge-success">
        <ShieldCheck size={10} aria-hidden="true" /> Author Verified
      </span>
    );
  }
  if (role === 'COLLABORATOR' || role === 'FORK_CONTRIBUTED') {
    return (
      <span className="cl-badge cl-badge-accent">
        <GitCommit size={10} aria-hidden="true" /> {role === 'COLLABORATOR' ? 'Collaborator' : 'Fork Contributed'}
      </span>
    );
  }
  if (role === 'FORK_NO_CONTRIBUTION') {
    return (
      <span className="cl-badge cl-badge-warn">
        <GitFork size={10} aria-hidden="true" /> Fork · 0 Commits
      </span>
    );
  }
  return (
    <span className="cl-badge cl-badge-neutral">Metadata Only</span>
  );
};

const GitHubConnectorPanel = ({
  token,
  onRepositoriesSynced,
  initialBanner = null,
  onClearInitialBanner
}) => {
  const [status, setStatus] = useState(null);
  const [repositories, setRepositories] = useState([]);
  const [languageSummary, setLanguageSummary] = useState([]);
  const [technologySummary, setTechnologySummary] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [showTokenForm, setShowTokenForm] = useState(false);
  const [personalToken, setPersonalToken] = useState('');
  const [banner, setBanner] = useState(() => initialBanner);
  const [repoFilter, setRepoFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [repoPage, setRepoPage] = useState(1);

  const fetchStatusAndRepos = useCallback(async () => {
    try {
      const [statusRes, reposRes] = await Promise.all([
        fetch(`${API_BASE}/api/github/status`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store'
        }),
        fetch(`${API_BASE}/api/github/repositories`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store'
        })
      ]);
      const [statusData, reposData] = await Promise.all([statusRes.json(), reposRes.json()]);
      if (statusData.success) setStatus(statusData);
      if (reposData.success) {
        setRepositories(reposData.repositories || []);
        setLanguageSummary(reposData.languageSummary || []);
        setTechnologySummary(reposData.technologySummary || []);
      }
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Failed to load GitHub connector state.' });
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    let active = true;
    const loadInitial = async () => {
      try {
        const [statusRes, reposRes] = await Promise.all([
          fetch(`${API_BASE}/api/github/status`, {
            headers: { Authorization: `Bearer ${token}` },
            cache: 'no-store'
          }),
          fetch(`${API_BASE}/api/github/repositories`, {
            headers: { Authorization: `Bearer ${token}` },
            cache: 'no-store'
          })
        ]);
        const [statusData, reposData] = await Promise.all([statusRes.json(), reposRes.json()]);
        if (!active) return;
        if (statusData.success) setStatus(statusData);
        if (reposData.success) {
          setRepositories(reposData.repositories || []);
          setLanguageSummary(reposData.languageSummary || []);
          setTechnologySummary(reposData.technologySummary || []);
        }
      } catch (err) {
        if (active) setBanner({ type: 'error', text: err.message || 'Failed to load GitHub connector state.' });
      } finally {
        if (active) setLoading(false);
      }
    };
    loadInitial();
    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    if (status?.syncStatus !== 'SYNCING') return undefined;
    const timer = setInterval(async () => {
      try {
        const res = await fetch(`${API_BASE}/api/github/status`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store'
        });
        const data = await res.json();
        if (data.success) {
          setStatus(data);
          if (data.syncStatus !== 'SYNCING') {
            clearInterval(timer);
            await fetchStatusAndRepos();
            if (onRepositoriesSynced) await onRepositoriesSynced();
            if (data.syncStatus === 'COMPLETED') {
              setBanner({
                type: 'success',
                text: `Synced ${data.syncStats?.totalRepos || 0} repositories, ${data.syncStats?.authoredCommitsTotal || 0} authored commits, and ${data.syncStats?.githubEvidenceCount || 0} skill evidence records.`
              });
            } else if (data.syncStatus === 'PARTIAL') {
              setBanner({
                type: 'warning',
                text: data.lastSyncError || 'GitHub sync completed partially due to API rate limits.'
              });
            } else if (data.syncStatus === 'FAILED') {
              setBanner({
                type: 'error',
                text: data.lastSyncError || 'GitHub repository sync failed.'
              });
            }
          }
        }
      } catch (err) {
        console.error(err);
      }
    }, 1800);
    return () => clearInterval(timer);
  }, [status?.syncStatus, token, fetchStatusAndRepos, onRepositoriesSynced]);

  const handleConnectOAuth = async () => {
    setActionLoading(true);
    setBanner(null);
    if (onClearInitialBanner) onClearInitialBanner();
    try {
      const res = await fetch(`${API_BASE}/api/github/connect`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success && data.url) {
        window.location.assign(data.url);
        return;
      }
      if (data.code === 'OAUTH_NOT_CONFIGURED') {
        setShowTokenForm(true);
        setBanner({
          type: 'warning',
          text: 'GitHub OAuth app credentials are not configured on the backend yet. You can connect immediately with a GitHub Personal Access Token below.'
        });
      } else {
        setBanner({ type: 'error', text: data.error || 'Could not start GitHub OAuth flow.' });
      }
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Network error starting GitHub connection.' });
    } finally {
      setActionLoading(false);
    }
  };

  const handleConnectToken = async (e) => {
    e.preventDefault();
    if (!personalToken.trim()) return;
    setActionLoading(true);
    setBanner(null);
    try {
      const res = await fetch(`${API_BASE}/api/github/connect-token`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ token: personalToken.trim() })
      });
      const data = await res.json();
      if (!data.success) {
        setBanner({ type: 'error', text: data.error || 'Invalid GitHub token.' });
        return;
      }
      setPersonalToken('');
      setShowTokenForm(false);
      setStatus({ ...data, syncStatus: 'SYNCING' });
      setBanner({ type: 'success', text: `Connected @${data.username}. Syncing repositories...` });
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Failed to connect GitHub token.' });
    } finally {
      setActionLoading(false);
    }
  };

  const handleSync = async (mode = 'full') => {
    setActionLoading(true);
    setBanner(null);
    try {
      const res = await fetch(`${API_BASE}/api/github/sync?mode=${mode}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (!data.success) {
        setBanner({ type: 'error', text: data.error || 'Failed to start GitHub sync.' });
        return;
      }
      setStatus((prev) => ({ ...(prev || {}), syncStatus: 'SYNCING' }));
      setBanner({
        type: 'success',
        text: mode === 'incremental'
          ? 'Incremental refresh started for updated repositories...'
          : 'Full GitHub scan started. Collecting commits, PRs, manifests, and skill evidence...'
      });
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Failed to trigger GitHub sync.' });
    } finally {
      setActionLoading(false);
    }
  };

  const handleRegisterWebhooks = async () => {
    setActionLoading(true);
    setBanner(null);
    try {
      const res = await fetch(`${API_BASE}/api/github/webhooks/register`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (!data.success) {
        setBanner({ type: 'error', text: data.error || 'Could not configure webhooks.' });
        return;
      }
      await fetchStatusAndRepos();
      setBanner({
        type: data.registeredCount > 0 ? 'success' : 'warning',
        text: data.note
      });
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Webhook setup check failed.' });
    } finally {
      setActionLoading(false);
    }
  };

  const handleDisconnect = async () => {
    if (!window.confirm('Disconnect GitHub and remove synced GitHub repository records and derived GitHub evidence?')) {
      return;
    }
    setActionLoading(true);
    setBanner(null);
    try {
      const res = await fetch(`${API_BASE}/api/github/disconnect`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (!data.success) {
        setBanner({ type: 'error', text: data.error || 'Failed to disconnect GitHub.' });
        return;
      }
      setStatus(data);
      setRepositories([]);
      setLanguageSummary([]);
      setTechnologySummary([]);
      if (onRepositoriesSynced) await onRepositoriesSynced();
      setBanner({ type: 'success', text: 'GitHub disconnected and synced artifacts removed.' });
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Error disconnecting GitHub.' });
    } finally {
      setActionLoading(false);
    }
  };

  const filteredRepos = useMemo(() => {
    const q = search.trim().toLowerCase();
    return repositories.filter((repo) => {
      if (repoFilter === 'AUTHORED' && (repo.authoredCommitCount || 0) === 0 && (repo.pullRequestsCount || 0) === 0) {
        return false;
      }
      if (repoFilter === 'ORIGINAL' && (repo.isFork || repo.isTemplate)) return false;
      if (repoFilter === 'FORKS' && !repo.isFork) return false;
      if (!q) return true;
      const haystack = [
        repo.name,
        repo.fullName,
        repo.description,
        repo.primaryLanguage,
        repo.contributionSummary,
        ...(repo.technologies || []),
        ...(repo.manifestFiles || [])
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [repositories, repoFilter, search]);

  const totalRepoPages = Math.max(1, Math.ceil(filteredRepos.length / REPOS_PER_PAGE));
  const safeRepoPage = Math.min(repoPage, totalRepoPages);
  const pagedRepos = useMemo(() => {
    const start = (safeRepoPage - 1) * REPOS_PER_PAGE;
    return filteredRepos.slice(start, start + REPOS_PER_PAGE);
  }, [filteredRepos, safeRepoPage]);

  const isSyncing = status?.syncStatus === 'SYNCING';

  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      <section className="ws-pane-block" aria-labelledby="heading-github-connector">
        <div className="cl-section-header" style={{ flexWrap: 'wrap', gap: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minInlineSize: 0 }}>
            {status?.connected && status?.avatarUrl ? (
              <img
                src={status.avatarUrl}
                alt={status.username || 'GitHub'}
                style={{
                  inlineSize: '42px',
                  blockSize: '42px',
                  borderRadius: '10px',
                  border: '1px solid var(--border-subtle)',
                  objectFit: 'cover'
                }}
              />
            ) : (
              <span
                style={{
                  inlineSize: '42px',
                  blockSize: '42px',
                  borderRadius: '10px',
                  border: '1px solid var(--border-subtle)',
                  background: 'var(--bg-surface)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--text-primary)'
                }}
                aria-hidden="true"
              >
                <GitBranch size={18} />
              </span>
            )}
            <div style={{ minInlineSize: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <h2 id="heading-github-connector" className="cl-section-title" style={{ margin: 0 }}>
                  GitHub Connector
                </h2>
                {status?.connected ? (
                  <span className="cl-badge cl-badge-success">
                    Connected · @{status.username}
                  </span>
                ) : status?.status === 'EXPIRED' ? (
                  <span className="cl-badge cl-badge-error">Token Expired</span>
                ) : (
                  <span className="cl-badge cl-badge-neutral">Not Connected</span>
                )}
                {isSyncing && <span className="cl-badge cl-badge-accent">Syncing...</span>}
              </div>
              <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
                {status?.connected
                  ? `Last synced ${formatRelativeOrDate(status.lastSyncedAt)}${
                      status.rateLimitRemaining !== null && status.rateLimitRemaining !== undefined
                        ? ` · API quota left: ${status.rateLimitRemaining}`
                        : ''
                    } · Sync mode: ${status.webhookStatus === 'ACTIVE' ? 'Webhook Auto-Sync' : 'Manual & Incremental'}`
                  : 'Connect your GitHub account to ingest repositories, commits, PRs, manifests, and skill evidence into your CareerLens graph.'}
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            {!status?.connected ? (
              <>
                <button
                  type="button"
                  onClick={handleConnectOAuth}
                  disabled={actionLoading || loading}
                  className="cl-btn cl-btn-primary"
                >
                  <GitBranch size={15} aria-hidden="true" />
                  Connect GitHub
                </button>
                <button
                  type="button"
                  onClick={() => setShowTokenForm((prev) => !prev)}
                  disabled={actionLoading || loading}
                  className="cl-btn cl-btn-secondary"
                >
                  <KeyRound size={14} aria-hidden="true" />
                  {showTokenForm ? 'Hide Token' : 'Use Personal Token'}
                </button>
              </>
            ) : (
              <>
                {status.profileUrl && (
                  <a
                    href={status.profileUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="cl-btn cl-btn-sm cl-btn-ghost"
                  >
                    @{status.username} <ExternalLink size={12} aria-hidden="true" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => handleSync('incremental')}
                  disabled={actionLoading}
                  className="cl-btn cl-btn-sm cl-btn-secondary"
                  title="Only inspect recently pushed repositories"
                >
                  <Zap size={13} aria-hidden="true" />
                  Quick Refresh
                </button>
                <button
                  type="button"
                  onClick={() => handleSync('full')}
                  disabled={actionLoading}
                  className="cl-btn cl-btn-sm cl-btn-secondary"
                >
                  <RefreshCw size={13} className={isSyncing ? 'animate-spin' : ''} aria-hidden="true" />
                  {isSyncing ? 'Retry Full Sync' : 'Full Rescan'}
                </button>
                <button
                  type="button"
                  onClick={handleRegisterWebhooks}
                  disabled={actionLoading || isSyncing}
                  className="cl-btn cl-btn-sm cl-btn-ghost"
                  title="Attempt automatic webhook registration where permissions allow"
                >
                  <Webhook size={13} aria-hidden="true" />
                  Webhooks
                </button>
                <button
                  type="button"
                  onClick={handleDisconnect}
                  disabled={actionLoading}
                  className="cl-btn cl-btn-sm cl-btn-danger"
                >
                  <Link2Off size={13} aria-hidden="true" />
                  Disconnect
                </button>
              </>
            )}
          </div>
        </div>

        {banner?.text && (
          <div
            className="dash-notice"
            role="status"
            style={{
              marginTop: '12px',
              borderColor:
                banner.type === 'error'
                  ? 'var(--accent-danger)'
                  : banner.type === 'warning'
                    ? 'var(--accent-warn)'
                    : 'var(--accent-primary)',
              color:
                banner.type === 'error'
                  ? 'var(--accent-danger)'
                  : banner.type === 'warning'
                    ? 'var(--accent-warn)'
                    : 'var(--text-primary)'
            }}
          >
            {banner.type === 'error' || banner.type === 'warning' ? (
              <AlertCircle size={15} style={{ flexShrink: 0 }} aria-hidden="true" />
            ) : (
              <CheckCircle2 size={15} style={{ flexShrink: 0, color: 'var(--accent-success)' }} aria-hidden="true" />
            )}
            <span style={{ flex: 1 }}>{banner.text}</span>
          </div>
        )}

        {!status?.connected && showTokenForm && (
          <form
            onSubmit={handleConnectToken}
            className="ws-subsurface"
            style={{ marginTop: '14px', padding: '14px', display: 'flex', flexDirection: 'column', gap: '10px' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                Connect with GitHub Personal Access Token
              </span>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                Scopes needed: read:user, public_repo (or repo for private repos)
              </span>
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <input
                type="password"
                className="cl-input"
                placeholder="ghp_xxxxxxxxxxxxxxxxxxxx or github_pat_..."
                value={personalToken}
                onChange={(e) => setPersonalToken(e.target.value)}
                required
                style={{ flex: '1 1 280px' }}
              />
              <button
                type="submit"
                disabled={actionLoading || !personalToken.trim()}
                className="cl-btn cl-btn-primary"
              >
                {actionLoading ? 'Connecting...' : 'Verify & Sync'}
              </button>
            </div>
          </form>
        )}

        {status?.connected && (
          <div style={{ marginTop: '16px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div
              className="ws-subsurface"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))',
                gap: '0'
              }}
            >
              <div className="ws-metric-cell" style={{ padding: '12px 14px' }}>
                <span className="cl-metric-label">Repositories</span>
                <span className="cl-metric-value" style={{ fontSize: '1.35rem' }}>
                  {status.syncStats?.totalRepos ?? repositories.length}
                </span>
                <span className="cl-metric-sub">
                  {status.syncStats?.originalRepos ?? 0} owned · {status.syncStats?.forkedRepos ?? 0} forks
                </span>
              </div>
              <div className="ws-metric-cell" style={{ padding: '12px 14px' }}>
                <span className="cl-metric-label">Authored Commits</span>
                <span className="cl-metric-value" style={{ fontSize: '1.35rem', color: 'var(--accent-status)' }}>
                  {status.syncStats?.authoredCommitsTotal ?? 0}
                </span>
                <span className="cl-metric-sub">Verified user commits</span>
              </div>
              <div className="ws-metric-cell" style={{ padding: '12px 14px' }}>
                <span className="cl-metric-label">PRs &amp; Issues</span>
                <span className="cl-metric-value" style={{ fontSize: '1.35rem' }}>
                  {(status.syncStats?.pullRequestsTotal ?? 0) + (status.syncStats?.issuesTotal ?? 0)}
                </span>
                <span className="cl-metric-sub">
                  {status.syncStats?.pullRequestsTotal ?? 0} PRs · {status.syncStats?.issuesTotal ?? 0} issues
                </span>
              </div>
              <div className="ws-metric-cell" style={{ padding: '12px 14px' }}>
                <span className="cl-metric-label">GitHub Evidence</span>
                <span className="cl-metric-value" style={{ fontSize: '1.35rem' }}>
                  {status.syncStats?.githubEvidenceCount ?? 0}
                </span>
                <span className="cl-metric-sub">
                  Across {status.syncStats?.languagesCount ?? languageSummary.length} languages
                </span>
              </div>
            </div>

            {status.scopes?.length > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)' }}>
                  Granted scopes:
                </span>
                {status.scopes.map((scope) => (
                  <span key={scope} className="cl-tag" style={{ fontSize: '0.72rem' }}>
                    {scope}
                  </span>
                ))}
              </div>
            )}

            {technologySummary.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <span className="cl-metric-label">Technology Context (Authored vs Total Repositories)</span>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  {technologySummary.map((item) => (
                    <span key={item.name} className="cl-tag" style={{ fontSize: '0.76rem' }}>
                      {item.name} · {item.authoredRepoCount}/{item.repoCount} authored
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {status?.connected && (
        <section className="ws-pane-block" aria-labelledby="heading-synced-repos">
          <div className="cl-section-header" style={{ flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Code size={16} style={{ color: 'var(--accent-primary)' }} aria-hidden="true" />
              <h3 id="heading-synced-repos" className="cl-section-title" style={{ margin: 0 }}>
                Analyzed Repositories
              </h3>
              <span className="cl-badge cl-badge-neutral">{filteredRepos.length}</span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
                <Search
                  size={13}
                  style={{ position: 'absolute', left: '10px', color: 'var(--text-muted)', pointerEvents: 'none' }}
                  aria-hidden="true"
                />
                <input
                  type="search"
                  className="cl-input"
                  placeholder="Filter repos or tech..."
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setRepoPage(1);
                  }}
                  style={{ paddingLeft: '30px', inlineSize: '210px', blockSize: '32px', fontSize: '0.8rem' }}
                />
              </div>

              {[
                { key: 'ALL', label: 'All' },
                { key: 'AUTHORED', label: 'Authored' },
                { key: 'ORIGINAL', label: 'Owned' },
                { key: 'FORKS', label: 'Forks' }
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    setRepoFilter(tab.key);
                    setRepoPage(1);
                  }}
                  className={`cl-btn cl-btn-sm ${repoFilter === tab.key ? 'cl-btn-primary' : 'cl-btn-secondary'}`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {filteredRepos.length === 0 ? (
            <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
              {isSyncing
                ? 'Sync in progress. Repositories, authored commits, and skill evidence will appear here shortly.'
                : repositories.length === 0
                  ? 'No repositories analyzed yet. Click Full Rescan to fetch repositories and contributions from GitHub.'
                  : 'No repositories match the current filter.'}
            </p>
          ) : (
            <div
              style={{
                border: '1px solid var(--ws-border)',
                borderRadius: '10px',
                overflow: 'hidden',
                backgroundColor: 'var(--bg-surface)'
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', paddingInline: '14px' }}>
                {pagedRepos.map((repo) => (
                  <div key={repo._id || repo.repoId} className="ws-flat-item">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px', flexWrap: 'wrap' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <a
                          href={repo.htmlUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="dash-text-link"
                          style={{ fontSize: '0.9rem', fontWeight: 600 }}
                        >
                          {repo.fullName || repo.name}
                          <ExternalLink size={12} aria-hidden="true" />
                        </a>
                        {repo.isPrivate && (
                          <span className="cl-badge cl-badge-neutral">
                            <Lock size={10} aria-hidden="true" /> Private
                          </span>
                        )}
                        {renderContributionBadge(repo)}
                        {repo.deepAnalysis?.hasTests && (
                          <span className="cl-badge cl-badge-success" title={`${repo.deepAnalysis.testFilesCount} test file(s) detected`}>
                            Tests ({repo.deepAnalysis.testFilesCount})
                          </span>
                        )}
                        {repo.deepAnalysis?.hasCiCd && (
                          <span className="cl-badge cl-badge-neutral">CI/CD</span>
                        )}
                        {repo.deepAnalysis?.hasContainerization && (
                          <span className="cl-badge cl-badge-neutral">Docker</span>
                        )}
                        {repo.deepAnalysis?.architecturalPatterns?.slice(0, 2).map((pat) => (
                          <span key={pat} className="cl-badge cl-badge-neutral" style={{ fontSize: '0.68rem' }}>
                            {pat}
                          </span>
                        ))}
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', fontSize: '0.76rem', color: 'var(--text-muted)', flexWrap: 'wrap' }}>
                        {repo.primaryLanguage && (
                          <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                            {repo.primaryLanguage}
                          </span>
                        )}
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }} title="Authored commits">
                          <GitCommit size={12} aria-hidden="true" /> {repo.authoredCommitCount || 0}
                        </span>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }} title="Pull Requests">
                          <GitPullRequest size={12} aria-hidden="true" /> {repo.pullRequestsCount || 0}
                        </span>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }} title="Stars">
                          <Star size={12} aria-hidden="true" /> {repo.stargazersCount || 0}
                        </span>
                        <span>
                          {repo.lastAuthoredCommitAt
                            ? `Commit ${formatRelativeOrDate(repo.lastAuthoredCommitAt)}`
                            : `Pushed ${formatRelativeOrDate(repo.pushedAt)}`}
                        </span>
                      </div>
                    </div>

                    {repo.contributionSummary && (
                      <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                        {repo.contributionSummary}
                      </div>
                    )}

                    {(repo.description || repo.readmeExcerpt) && (
                      <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', lineHeight: 1.45, marginTop: '6px' }}>
                        {repo.description || repo.readmeExcerpt}
                      </p>
                    )}

                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap', marginTop: '8px' }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                        {(repo.technologies || []).map((tech) => (
                          <span key={tech} className="cl-tag" style={{ fontSize: '0.73rem' }}>
                            {tech}
                          </span>
                        ))}
                      </div>

                      {repo.manifestFiles?.length > 0 && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                          <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Manifests:</span>
                          {repo.manifestFiles.map((file) => (
                            <span key={file} className="cl-badge cl-badge-neutral" style={{ fontSize: '0.7rem' }}>
                              {file}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <PaginationControls
                currentPage={safeRepoPage}
                totalItems={filteredRepos.length}
                pageSize={REPOS_PER_PAGE}
                onPageChange={setRepoPage}
                itemLabel="repositories"
              />
            </div>
          )}
        </section>
      )}
    </div>
  );
};

export default GitHubConnectorPanel;

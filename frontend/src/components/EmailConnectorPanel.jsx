import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  Copy,
  FileUp,
  Mail,
  RefreshCw,
  RotateCcw,
  Send,
  AlertTriangle,
  ExternalLink,
  CheckCircle2,
  XCircle,
  Link2,
  Unlink,
  Search
} from 'lucide-react';
import { API_BASE, formatDateTime } from '../utils/opportunityHelpers';

const PROVIDER_META = [
  { key: 'gmail', label: 'Gmail Connector', badge: 'Google OAuth / Gmail API' },
  { key: 'outlook', label: 'Outlook Connector', badge: 'Microsoft Graph Mail.Read' }
];

const getStoredUserEmail = () => {
  try {
    return JSON.parse(localStorage.getItem('user') || '{}')?.email || '';
  } catch {
    return '';
  }
};

const EmailConnectorPanel = ({ token, initialBanner = null, onClearInitialBanner }) => {
  const [loading, setLoading] = useState(true);
  const [forwarding, setForwarding] = useState({ address: '', updatedAt: null });
  const [connectors, setConnectors] = useState({
    gmail: { connected: false, status: 'DISCONNECTED', oauthConfigured: false, stats: {} },
    outlook: { connected: false, status: 'DISCONNECTED', oauthConfigured: false, stats: {} }
  });
  const [records, setRecords] = useState([]);
  const [stats, setStats] = useState({ total: 0, ingested: 0, duplicates: 0, skipped: 0 });
  const [copied, setCopied] = useState(false);
  const [rotating, setRotating] = useState(false);

  const [sender, setSender] = useState('');
  const [subject, setSubject] = useState('');
  const [bodyText, setBodyText] = useState('');
  const [attachments, setAttachments] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState(initialBanner);

  const [tokenInputs, setTokenInputs] = useState({ gmail: '', outlook: '' });
  const [showTokenBox, setShowTokenBox] = useState({ gmail: false, outlook: false });
  const [providerMessages, setProviderMessages] = useState({ gmail: [], outlook: [] });
  const [selectedIds, setSelectedIds] = useState({ gmail: [], outlook: [] });
  const [queryInputs, setQueryInputs] = useState({ gmail: '', outlook: '' });
  const [busyProvider, setBusyProvider] = useState({ gmail: '', outlook: '' });
  const [betaRequest, setBetaRequest] = useState(null);
  const [betaEmail, setBetaEmail] = useState(getStoredUserEmail);
  const [betaNote, setBetaNote] = useState('');
  const [editingBeta, setEditingBeta] = useState(false);
  const [submittingBeta, setSubmittingBeta] = useState(false);

  const fetchEmailState = useCallback(async () => {
    setLoading(true);
    try {
      const [fwdRes, connRes, betaRes] = await Promise.all([
        fetch(`${API_BASE}/api/email/forwarding`, {
          headers: { Authorization: `Bearer ${token}` }
        }),
        fetch(`${API_BASE}/api/email/connectors/status`, {
          headers: { Authorization: `Bearer ${token}` }
        }),
        fetch(`${API_BASE}/api/email/gmail/beta-request/status`, {
          headers: { Authorization: `Bearer ${token}` }
        })
      ]);

      const fwdData = await fwdRes.json();
      if (fwdRes.ok && fwdData.success) {
        setForwarding(fwdData.forwarding || { address: '' });
        setRecords(fwdData.records || []);
        setStats(fwdData.stats || { total: 0, ingested: 0, duplicates: 0, skipped: 0 });
      }

      const connData = await connRes.json();
      if (connRes.ok && connData.success && connData.connectors) {
        setConnectors(connData.connectors);
      }

      const betaData = await betaRes.json();
      if (betaRes.ok && betaData.success && betaData.request) {
        setBetaRequest(betaData.request);
        setBetaEmail(betaData.request.email || getStoredUserEmail());
        setBetaNote(betaData.request.note || '');
      }
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Could not load email ingestion settings.' });
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    fetchEmailState();
  }, [fetchEmailState]);

  useEffect(() => {
    const refreshHandler = () => fetchEmailState();
    window.addEventListener('careerlens:opportunity_updated', refreshHandler);
    return () => window.removeEventListener('careerlens:opportunity_updated', refreshHandler);
  }, [fetchEmailState]);

  useEffect(() => {
    if (initialBanner) {
      setFeedback(initialBanner);
      onClearInitialBanner?.();
    }
  }, [initialBanner, onClearInitialBanner]);

  const handleCopyAddress = () => {
    if (!forwarding.address) return;
    navigator.clipboard.writeText(forwarding.address);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleRotateAddress = async () => {
    setRotating(true);
    setFeedback(null);
    try {
      const res = await fetch(`${API_BASE}/api/email/forwarding/regenerate`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setForwarding(data.forwarding);
        setFeedback({ type: 'success', text: 'Forwarding address rotated. Previous address is now deactivated.' });
      } else {
        setFeedback({ type: 'error', text: data.error || 'Could not rotate address.' });
      }
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setRotating(false);
    }
  };

  const handleOAuthConnect = async (providerKey) => {
    setFeedback(null);
    try {
      const res = await fetch(`${API_BASE}/api/email/${providerKey}/connect`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok && data.url) {
        window.location.href = data.url;
        return;
      }
      setFeedback({
        type: 'warn',
        text: data.error || `${providerKey} OAuth is not configured yet. You can paste an access token below to test.`
      });
      setShowTokenBox((prev) => ({ ...prev, [providerKey]: true }));
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleConnectToken = async (e, providerKey) => {
    e.preventDefault();
    const accessToken = tokenInputs[providerKey]?.trim();
    if (!accessToken) return;

    setBusyProvider((prev) => ({ ...prev, [providerKey]: 'connecting' }));
    setFeedback(null);
    try {
      const res = await fetch(`${API_BASE}/api/email/${providerKey}/connect-token`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ accessToken })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setConnectors(data.connectors);
        setTokenInputs((prev) => ({ ...prev, [providerKey]: '' }));
        setShowTokenBox((prev) => ({ ...prev, [providerKey]: false }));
        setFeedback({ type: 'success', text: data.message });
      } else {
        setFeedback({ type: 'error', text: data.error || 'Token validation failed.' });
      }
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setBusyProvider((prev) => ({ ...prev, [providerKey]: '' }));
    }
  };

  const handleFetchMessages = async (providerKey) => {
    setBusyProvider((prev) => ({ ...prev, [providerKey]: 'listing' }));
    setFeedback(null);
    try {
      const q = queryInputs[providerKey] ? `?q=${encodeURIComponent(queryInputs[providerKey])}` : '';
      const res = await fetch(`${API_BASE}/api/email/${providerKey}/messages${q}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setProviderMessages((prev) => ({ ...prev, [providerKey]: data.messages || [] }));
        setSelectedIds((prev) => ({ ...prev, [providerKey]: [] }));
        if ((data.messages || []).length === 0) {
          setFeedback({ type: 'warn', text: `No matching messages returned by ${providerKey}.` });
        }
      } else {
        setFeedback({ type: 'error', text: data.error || 'Could not fetch messages.' });
        await fetchEmailState();
      }
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setBusyProvider((prev) => ({ ...prev, [providerKey]: '' }));
    }
  };

  const toggleSelectMsg = (providerKey, id) => {
    setSelectedIds((prev) => {
      const list = prev[providerKey] || [];
      return {
        ...prev,
        [providerKey]: list.includes(id) ? list.filter((x) => x !== id) : [...list, id]
      };
    });
  };

  const handleSyncProvider = async (providerKey, onlySelected = false) => {
    setBusyProvider((prev) => ({ ...prev, [providerKey]: 'syncing' }));
    setFeedback(null);
    try {
      const messageIds = onlySelected ? (selectedIds[providerKey] || []) : [];
      const res = await fetch(`${API_BASE}/api/email/${providerKey}/sync`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          messageIds,
          query: queryInputs[providerKey] || ''
        })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        const s = data.summary || {};
        setFeedback({
          type: s.ingested > 0 ? 'success' : 'warn',
          text: `${providerKey === 'gmail' ? 'Gmail' : 'Outlook'} sync finished: ${s.ingested || 0} ingested, ${s.duplicates || 0} duplicates, ${s.skipped || 0} skipped.`
        });
        setSelectedIds((prev) => ({ ...prev, [providerKey]: [] }));
      } else {
        setFeedback({ type: 'error', text: data.error || 'Sync failed.' });
      }
      await fetchEmailState();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setBusyProvider((prev) => ({ ...prev, [providerKey]: '' }));
    }
  };

  const handleBetaRequest = async (e) => {
    e.preventDefault();
    const cleaned = betaEmail.trim().toLowerCase();
    if (!cleaned) return;
    setSubmittingBeta(true);
    setFeedback(null);
    try {
      const res = await fetch(`${API_BASE}/api/email/gmail/beta-request`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ email: cleaned, note: betaNote.trim() })
      });
      const data = await res.json();
      if (res.ok && data.success && data.request) {
        setBetaRequest(data.request);
        setBetaEmail(data.request.email);
        setBetaNote(data.request.note || '');
        setEditingBeta(false);
        setFeedback({ type: 'success', text: `Beta request sent for ${data.request.email}.` });
      } else {
        setFeedback({ type: 'error', text: data.error || 'Could not submit beta access request.' });
      }
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSubmittingBeta(false);
    }
  };

  const handleDisconnect = async (providerKey) => {
    setBusyProvider((prev) => ({ ...prev, [providerKey]: 'disconnecting' }));
    setFeedback(null);
    try {
      const res = await fetch(`${API_BASE}/api/email/${providerKey}/disconnect`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setConnectors(data.connectors);
        setProviderMessages((prev) => ({ ...prev, [providerKey]: [] }));
        setSelectedIds((prev) => ({ ...prev, [providerKey]: [] }));
        setFeedback({ type: 'success', text: data.message });
      }
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setBusyProvider((prev) => ({ ...prev, [providerKey]: '' }));
    }
  };

  const handleIngestForwarded = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const formData = new FormData();
      if (sender.trim()) formData.append('sender', sender.trim());
      if (subject.trim()) formData.append('subject', subject.trim());
      if (bodyText.trim()) formData.append('bodyText', bodyText.trim());
      for (const file of attachments) {
        formData.append('attachments', file);
      }

      const res = await fetch(`${API_BASE}/api/email/ingest-forwarded`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData
      });
      const data = await res.json();

      if (data.isDuplicate) {
        setFeedback({
          type: 'warn',
          text: data.message || 'Duplicate email skipped — opportunity already exists in Job Inbox.',
          opportunityId: data.opportunity?._id
        });
      } else if (data.skipped) {
        setFeedback({
          type: 'warn',
          text: `Email skipped (${data.status}): ${data.error}`
        });
      } else if (res.ok && data.success) {
        setFeedback({
          type: 'success',
          text: 'Forwarded email ingested and queued for JD extraction & compatibility scoring.',
          opportunityId: data.opportunity?._id
        });
        setSender('');
        setSubject('');
        setBodyText('');
        setAttachments([]);
      } else {
        setFeedback({ type: 'error', text: data.error || 'Failed to ingest forwarded email.' });
      }
      await fetchEmailState();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Network error ingesting email.' });
    } finally {
      setSubmitting(false);
    }
  };

  const getStatusBadgeStyle = (status) => {
    if (status === 'INGESTED' || status === 'ACTIVE' || status === 'COMPLETED') {
      return { background: 'var(--status-success-bg)', color: 'var(--status-success-text)', border: '1px solid var(--status-success-border)' };
    }
    if (status === 'DUPLICATE_SKIPPED' || status === 'UNRELATED_SKIPPED' || status === 'PARTIAL') {
      return { background: 'var(--status-warn-bg)', color: 'var(--status-warn-text)', border: '1px solid var(--status-warn-border)' };
    }
    if (status === 'EXPIRED' || status === 'FAILED' || status === 'FAILED_ATTACHMENT') {
      return { background: 'var(--status-error-bg)', color: 'var(--status-error-text)', border: '1px solid var(--status-error-border)' };
    }
    return { background: 'var(--bg-surface)', color: 'var(--text-secondary)', border: '1px solid var(--line-subtle)' };
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      {feedback && (
        <div style={{
          padding: '10px 14px',
          borderRadius: '8px',
          fontSize: '0.8rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '10px',
          flexWrap: 'wrap',
          background: feedback.type === 'success' ? 'var(--status-success-bg)' : feedback.type === 'warn' ? 'var(--status-warn-bg)' : 'var(--status-error-bg)',
          border: `1px solid ${feedback.type === 'success' ? 'var(--status-success-border)' : feedback.type === 'warn' ? 'var(--status-warn-border)' : 'var(--status-error-border)'}`,
          color: feedback.type === 'success' ? 'var(--status-success-text)' : feedback.type === 'warn' ? 'var(--status-warn-text)' : 'var(--status-error-text)'
        }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            {feedback.type === 'success' ? <CheckCircle2 size={15} /> : feedback.type === 'warn' ? <AlertTriangle size={15} /> : <XCircle size={15} />}
            {feedback.text}
          </span>
          {feedback.opportunityId && (
            <Link to={`/jobs/${feedback.opportunityId}`} className="dash-text-link" style={{ fontSize: '0.78rem', fontWeight: 700 }}>
              Open Opportunity <ExternalLink size={12} />
            </Link>
          )}
        </div>
      )}

      <section className="ws-pane-block">
        <div className="cl-section-header">
          <h2 className="cl-section-title">
            <Mail size={16} color="var(--accent-status)" aria-hidden="true" />
            Forward-to-CareerLens Ingestion
          </h2>
          <span className="cl-badge cl-badge-preview">Preview</span>
        </div>

        <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          Forward placement-cell notices, recruiter emails, or job alerts (including PDF, DOCX, TXT, or screenshot attachments) directly to your personal CareerLens address below.
        </p>

        <div className="ws-subsurface" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0, flex: 1 }}>
            <span style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
              Your Personal Forwarding Address
            </span>
            <code style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--text-primary)', wordBreak: 'break-all' }}>
              {loading ? 'Loading address...' : forwarding.address || 'Unavailable'}
            </code>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              type="button"
              onClick={handleCopyAddress}
              disabled={!forwarding.address}
              className="cl-btn cl-btn-sm cl-btn-primary"
            >
              {copied ? <Check size={13} /> : <Copy size={13} />}
              {copied ? 'Copied' : 'Copy Address'}
            </button>
            <button
              type="button"
              onClick={handleRotateAddress}
              disabled={rotating}
              className="cl-btn cl-btn-sm cl-btn-secondary"
              title="Generate a new forwarding token and invalidate the old one"
            >
              <RotateCcw size={13} className={rotating ? 'animate-spin' : ''} />
              Rotate
            </button>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: '8px' }}>
          <div className="ws-subsurface" style={{ padding: '10px 12px' }}>
            <div style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--accent-status)' }}>{stats.ingested}</div>
            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600 }}>Ingested Jobs</div>
          </div>
          <div className="ws-subsurface" style={{ padding: '10px 12px' }}>
            <div style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--text-primary)' }}>{stats.duplicates}</div>
            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600 }}>Duplicates Blocked</div>
          </div>
          <div className="ws-subsurface" style={{ padding: '10px 12px' }}>
            <div style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--status-warn-text)' }}>{stats.skipped}</div>
            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600 }}>Unrelated / Skipped</div>
          </div>
        </div>
      </section>

      <section className="ws-pane-block">
        <div className="cl-section-header">
          <h2 className="cl-section-title">
            <Link2 size={16} color="var(--accent-status)" aria-hidden="true" />
            Authorized Email Connectors (Gmail &amp; Outlook)
          </h2>
          <span className="cl-section-meta">Sync job &amp; placement messages</span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))', gap: '12px' }}>
          {PROVIDER_META.map(({ key, label, badge }) => {
            const conn = connectors[key] || {};
            const msgs = providerMessages[key] || [];
            const selected = selectedIds[key] || [];
            const busy = busyProvider[key];

            return (
              <div key={key} className="ws-subsurface" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '0.92rem', fontWeight: 700, color: 'var(--text-primary)' }}>{label}</span>
                      {key === 'gmail' && (
                        <span className="cl-badge cl-badge-warn" style={{ fontSize: '0.62rem', padding: '1px 6px' }}>
                          Beta
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{badge}</div>
                  </div>
                  <span style={{ fontSize: '0.68rem', fontWeight: 700, padding: '2px 7px', borderRadius: '4px', ...getStatusBadgeStyle(conn.status) }}>
                    {conn.status || 'DISCONNECTED'}
                  </span>
                </div>

                {conn.emailAddress && (
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                    Account: <strong style={{ color: 'var(--text-primary)' }}>{conn.emailAddress}</strong>
                    {conn.lastSyncedAt && (
                      <span style={{ display: 'block', fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                        Last sync: {formatDateTime(conn.lastSyncedAt)} ({conn.syncStatus})
                      </span>
                    )}
                  </div>
                )}

                {conn.lastSyncError && (
                  <div style={{ fontSize: '0.74rem', padding: '6px 8px', borderRadius: '6px', background: 'var(--status-error-bg)', color: 'var(--status-error-text)', border: '1px solid var(--status-error-border)' }}>
                    {conn.lastSyncError}
                  </div>
                )}

                {conn.connected ? (
                  <>
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                      <input
                        type="text"
                        className="cl-input"
                        style={{ flex: 1, minWidth: '140px', padding: '5px 8px', fontSize: '0.74rem' }}
                        placeholder="Filter query (optional)..."
                        value={queryInputs[key]}
                        onChange={(e) => setQueryInputs((prev) => ({ ...prev, [key]: e.target.value }))}
                      />
                      <button
                        type="button"
                        onClick={() => handleFetchMessages(key)}
                        disabled={Boolean(busy)}
                        className="cl-btn cl-btn-xs cl-btn-secondary"
                      >
                        <Search size={12} /> {busy === 'listing' ? 'Loading...' : 'Browse'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSyncProvider(key, false)}
                        disabled={Boolean(busy)}
                        className="cl-btn cl-btn-xs cl-btn-primary"
                      >
                        <RefreshCw size={12} className={busy === 'syncing' ? 'animate-spin' : ''} />
                        {busy === 'syncing' ? 'Syncing...' : 'Sync Recent'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDisconnect(key)}
                        disabled={Boolean(busy)}
                        className="cl-btn cl-btn-xs cl-btn-danger"
                        title="Disconnect and revoke stored token"
                      >
                        <Unlink size={12} />
                      </button>
                    </div>

                    {msgs.length > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', borderTop: '1px solid var(--line-subtle)', paddingTop: '8px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)' }}>
                            Select messages ({selected.length}/{msgs.length})
                          </span>
                          {selected.length > 0 && (
                            <button
                              type="button"
                              onClick={() => handleSyncProvider(key, true)}
                              disabled={Boolean(busy)}
                              className="cl-btn cl-btn-xs cl-btn-primary"
                            >
                              Import Selected ({selected.length})
                            </button>
                          )}
                        </div>
                        <div style={{ maxHeight: '210px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                          {msgs.map((m) => {
                            const checked = selected.includes(m.id);
                            return (
                              <label
                                key={m.id}
                                style={{
                                  display: 'flex',
                                  alignItems: 'flex-start',
                                  gap: '8px',
                                  padding: '6px 8px',
                                  borderRadius: '6px',
                                  background: checked ? 'var(--bg-surface-elevated)' : 'var(--bg-surface)',
                                  border: `1px solid ${checked ? 'var(--accent-status)' : 'var(--line-subtle)'}`,
                                  cursor: 'pointer',
                                  fontSize: '0.74rem'
                                }}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleSelectMsg(key, m.id)}
                                  style={{ marginTop: '2px' }}
                                />
                                <div style={{ flex: 1, minWidth: 0 }}>
                                  <div style={{ fontWeight: 700, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                    {m.subject}
                                  </div>
                                  <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                    {m.sender}
                                  </div>
                                </div>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {key === 'gmail' && betaRequest?.status === 'APPROVED' && !editingBeta && (
                      <div style={{ padding: '9px 10px', borderRadius: '6px', background: 'var(--status-success-bg)', color: 'var(--status-success-text)', border: '1px solid var(--status-success-border)', display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.73rem' }}>
                        <span>
                          Beta access approved for <strong>{betaRequest.email}</strong> — click Connect Gmail below to link your inbox.
                        </span>
                        <div>
                          <button
                            type="button"
                            onClick={() => setEditingBeta(true)}
                            style={{ background: 'none', border: 0, padding: 0, color: 'inherit', textDecoration: 'underline', fontSize: '0.71rem', cursor: 'pointer' }}
                          >
                            Request for a different email
                          </button>
                        </div>
                      </div>
                    )}

                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        onClick={() => handleOAuthConnect(key)}
                        className="cl-btn cl-btn-sm cl-btn-primary"
                      >
                        <Link2 size={13} /> Connect {key === 'gmail' ? 'Gmail' : 'Outlook'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowTokenBox((prev) => ({ ...prev, [key]: !prev[key] }))}
                        className="cl-btn cl-btn-sm cl-btn-secondary"
                      >
                        Use Access Token
                      </button>
                    </div>

                    {showTokenBox[key] && (
                      <form onSubmit={(e) => handleConnectToken(e, key)} style={{ display: 'flex', gap: '6px' }}>
                        <input
                          type="password"
                          className="cl-input"
                          style={{ flex: 1, padding: '5px 8px', fontSize: '0.74rem' }}
                          placeholder={`Paste ${key === 'gmail' ? 'Gmail' : 'Microsoft Graph'} OAuth access token...`}
                          value={tokenInputs[key]}
                          onChange={(e) => setTokenInputs((prev) => ({ ...prev, [key]: e.target.value }))}
                        />
                        <button type="submit" disabled={busy === 'connecting'} className="cl-btn cl-btn-xs cl-btn-primary">
                          {busy === 'connecting' ? 'Saving...' : 'Save'}
                        </button>
                      </form>
                    )}

                    {key === 'gmail' && (betaRequest?.status !== 'APPROVED' || editingBeta) && (
                      <div style={{ marginTop: '4px', padding: '9px 10px', borderRadius: '6px', background: 'var(--bg-surface)', border: '1px solid var(--line-subtle)', display: 'flex', flexDirection: 'column', gap: '7px' }}>
                        <div style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                          Request Beta Access
                        </div>
                        <p style={{ margin: 0, fontSize: '0.72rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                          Gmail sync is in closed beta (Google OAuth test allowlist). Submit your Gmail address to request activation.
                        </p>
                        {betaRequest && !editingBeta ? (
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', padding: '6px 8px', borderRadius: '5px', background: 'var(--status-warn-bg)', color: 'var(--status-warn-text)', border: '1px solid var(--status-warn-border)', fontSize: '0.72rem' }}>
                            <span>
                              {`Beta request sent for ${betaRequest.email} — pending approval`}
                            </span>
                            <button
                              type="button"
                              onClick={() => setEditingBeta(true)}
                              className="cl-btn cl-btn-xs cl-btn-secondary"
                            >
                              Update email
                            </button>
                          </div>
                        ) : (
                          <form onSubmit={handleBetaRequest} style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                            <input
                              type="email"
                              required
                              className="cl-input"
                              style={{ padding: '5px 8px', fontSize: '0.74rem' }}
                              placeholder="your.name@gmail.com"
                              value={betaEmail}
                              onChange={(e) => setBetaEmail(e.target.value)}
                            />
                            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                              <input
                                type="text"
                                maxLength={300}
                                className="cl-input"
                                style={{ flex: 1, minWidth: '140px', padding: '5px 8px', fontSize: '0.74rem' }}
                                placeholder="Optional note (e.g. placement season)..."
                                value={betaNote}
                                onChange={(e) => setBetaNote(e.target.value)}
                              />
                              <button
                                type="submit"
                                disabled={submittingBeta}
                                className="cl-btn cl-btn-xs cl-btn-primary"
                              >
                                {submittingBeta ? 'Sending...' : 'Request Access'}
                              </button>
                              {betaRequest && (
                                <button
                                  type="button"
                                  onClick={() => setEditingBeta(false)}
                                  className="cl-btn cl-btn-xs cl-btn-secondary"
                                >
                                  Cancel
                                </button>
                              )}
                            </div>
                          </form>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section className="ws-pane-block">
        <div className="cl-section-header">
          <h3 className="cl-section-title">
            <FileUp size={15} color="var(--accent-status)" aria-hidden="true" />
            Import Forwarded Email / <code>.eml</code> File
          </h3>
        </div>

        <form onSubmit={handleIngestForwarded} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '8px' }}>
            <input
              type="text"
              className="cl-input"
              placeholder="Sender (e.g. placement@college.edu)"
              value={sender}
              onChange={(e) => setSender(e.target.value)}
            />
            <input
              type="text"
              className="cl-input"
              placeholder="Email Subject (e.g. Fwd: SDE Intern Hiring - Acme)"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
            />
          </div>

          <textarea
            rows={4}
            className="cl-textarea"
            placeholder="Paste forwarded email body here (or leave empty if uploading an .eml / JD attachment below)..."
            value={bodyText}
            onChange={(e) => setBodyText(e.target.value)}
          />

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
            <label style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
              <input
                type="file"
                multiple
                accept=".eml,.pdf,.docx,.doc,.txt,.png,.jpg,.jpeg,.webp"
                onChange={(e) => setAttachments(Array.from(e.target.files || []))}
              />
              {attachments.length > 0 && (
                <span className="cl-badge cl-badge-neutral">{attachments.length} file(s) selected</span>
              )}
            </label>

            <button type="submit" disabled={submitting} className="cl-btn cl-btn-primary">
              <Send size={13} />
              {submitting ? 'Parsing & Queueing...' : 'Ingest Forwarded Email'}
            </button>
          </div>
        </form>
      </section>

      <section className="ws-pane-block">
        <div className="cl-section-header">
          <h3 className="cl-section-title">Recent Email Ingestion History ({records.length})</h3>
          <button type="button" onClick={fetchEmailState} className="cl-btn cl-btn-xs cl-btn-secondary">
            <RefreshCw size={12} /> Refresh
          </button>
        </div>

        {records.length === 0 ? (
          <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
            No forwarded, captured, or synced emails yet.
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {records.map((rec) => (
              <div key={rec._id} className="ws-subsurface" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                <div style={{ flex: 1, minWidth: '220px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', marginBottom: '3px' }}>
                    <span style={{ fontSize: '0.66rem', fontWeight: 700, padding: '2px 6px', borderRadius: '4px', ...getStatusBadgeStyle(rec.status) }}>
                      {rec.status.replace(/_/g, ' ')}
                    </span>
                    <span className="cl-badge cl-badge-neutral" style={{ fontSize: '0.66rem' }}>
                      {rec.channel.replace(/_/g, ' ')}
                    </span>
                    <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                      {formatDateTime(rec.createdAt)}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                    {rec.subject || '(No Subject)'}
                  </div>
                  <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                    From: {rec.sender || 'Unknown sender'}
                  </div>
                  {rec.reason && (
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                      {rec.reason}
                    </div>
                  )}
                </div>

                {rec.opportunity && (
                  <Link
                    to={`/jobs/${rec.opportunity._id || rec.opportunity}`}
                    className="cl-btn cl-btn-xs cl-btn-secondary"
                    style={{ textDecoration: 'none' }}
                  >
                    View Job <ExternalLink size={11} />
                  </Link>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

export default EmailConnectorPanel;

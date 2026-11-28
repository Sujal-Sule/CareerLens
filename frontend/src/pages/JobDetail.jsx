import React, { useState, useEffect, useCallback } from 'react';
import { Link, useParams, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft, RefreshCw, AlertTriangle, ExternalLink, Clock, MapPin,
  FileText, Edit3, Save, Archive, ArchiveRestore, Trash2, ShieldCheck,
  Briefcase, GraduationCap, BookOpen, CheckCircle, Compass,
  Calendar, CheckSquare, Square, History, UserCheck, Plus,
  ListChecks, Target, Sparkles, ChevronDown, ChevronUp, Copy, Check
} from 'lucide-react';
import CompatibilityPanel from '../components/CompatibilityPanel';
import { JobDetailSkeleton } from '../components/Skeletons';
import {
  API_BASE,
  PIPELINE_STATUS_OPTIONS,
  LIFECYCLE_STAGES,
  formatStageLabel,
  formatSourceLabel,
  formatShortDate,
  formatDateTime
} from '../utils/opportunityHelpers';
import {
  getWorkspaceCache,
  invalidateWorkspaceCache,
  isWorkspaceCacheFresh,
  setWorkspaceCache
} from '../utils/workspaceCache';

const JobDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const token = localStorage.getItem('token');
  const detailKey = `jobDetail:${id}`;
  const cachedDetail = getWorkspaceCache(detailKey, token)?.data || null;
  const cachedOpp = cachedDetail?.opportunity || null;

  const [detail, setDetail] = useState(() => cachedDetail);
  const [loading, setLoading] = useState(() => !cachedDetail);
  const [error, setError] = useState('');
  const [matchLoading, setMatchLoading] = useState(false);
  const [isReprocessing, setIsReprocessing] = useState(false);
  const [activeTab, setActiveTab] = useState('match');
  const [expandedReqQuotes, setExpandedReqQuotes] = useState({});
  const [copiedRawText, setCopiedRawText] = useState(false);

  const toggleReqQuote = (reqId) => {
    setExpandedReqQuotes(prev => ({ ...prev, [reqId]: !prev[reqId] }));
  };

  const [showFixEditor, setShowFixEditor] = useState(
    () => searchParams.get('fix') === '1' || Boolean(cachedDetail?.attention?.isFailed)
  );
  const [editForm, setEditForm] = useState(() => ({
    title: cachedOpp?.title || '',
    company: cachedOpp?.company || '',
    location: cachedOpp?.location || '',
    deadline: cachedOpp?.deadline || '',
    url: cachedOpp?.url || cachedOpp?.sourceUrl || '',
    rawText: cachedOpp?.rawText || cachedOpp?.description || ''
  }));
  const [notesInput, setNotesInput] = useState(() => cachedOpp?.notes || '');
  const [notesSaved, setNotesSaved] = useState(false);
  const [showFullSourceText, setShowFullSourceText] = useState(false);

  const [appliedAtInput, setAppliedAtInput] = useState('');
  const [interviewDateInput, setInterviewDateInput] = useState('');
  const [assessmentDateInput, setAssessmentDateInput] = useState('');
  const [checklist, setChecklist] = useState([]);
  const [newChecklistText, setNewChecklistText] = useState('');
  const [appDetailsSaved, setAppDetailsSaved] = useState(false);
  const [assessmentForm, setAssessmentForm] = useState({
    platform: '',
    url: '',
    status: 'NOT_STARTED',
    deadline: '',
    notes: ''
  });

  const syncFormFromOpp = (opp) => {
    if (!opp) return;
    setEditForm({
      title: opp.title || '',
      company: opp.company || '',
      location: opp.location || '',
      deadline: opp.deadline || '',
      url: opp.url || opp.sourceUrl || '',
      rawText: opp.rawText || opp.description || ''
    });
    setNotesInput(opp.notes || '');
    setAppliedAtInput(opp.appliedAt ? new Date(opp.appliedAt).toISOString().split('T')[0] : '');
    setInterviewDateInput(opp.interviewDate ? new Date(opp.interviewDate).toISOString().split('T')[0] : '');
    setAssessmentDateInput(opp.assessmentDate ? new Date(opp.assessmentDate).toISOString().split('T')[0] : '');
    setAssessmentForm({
      platform: opp.employerAssessment?.platform || '',
      url: opp.employerAssessment?.url || '',
      status: opp.employerAssessment?.status || 'NOT_STARTED',
      deadline: opp.employerAssessment?.deadline ? new Date(opp.employerAssessment.deadline).toISOString().split('T')[0] : (opp.assessmentDate ? new Date(opp.assessmentDate).toISOString().split('T')[0] : ''),
      notes: opp.employerAssessment?.notes || ''
    });
    setChecklist(Array.isArray(opp.preparationChecklist) && opp.preparationChecklist.length > 0 ? opp.preparationChecklist : [
      { label: 'Review required technical skills & prerequisites', completed: false },
      { label: 'Tailor resume & portfolio proof points', completed: false },
      { label: 'Prepare behavioral project stories (STAR)', completed: false }
    ]);
  };

  const fetchDetail = useCallback(async (refreshMatch = false) => {
    try {
      const qs = refreshMatch ? '?refresh=true' : '';
      const res = await fetch(`${API_BASE}/api/opportunities/${id}/detail${qs}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || 'Could not load opportunity detail.');
        return;
      }
      setDetail(data);
      setWorkspaceCache(detailKey, data, token);
      setError('');
      syncFormFromOpp(data.opportunity);
      if (data.attention?.isFailed || data.attention?.isIncomplete) {
        setShowFixEditor(prev => prev || searchParams.get('fix') === '1' || data.attention.isFailed);
      }
    } catch (err) {
      setError(err.message || 'Network error while loading opportunity.');
    } finally {
      setLoading(false);
    }
  }, [id, detailKey, token, searchParams]);

  useEffect(() => {
    const entry = getWorkspaceCache(detailKey, token)?.data;
    if (entry) {
      setDetail(entry);
      syncFormFromOpp(entry.opportunity);
      setLoading(false);
    }
    const status = entry?.opportunity?.processingStatus;
    const isRunningCached = status === 'PENDING' || status === 'PROCESSING';
    if (isWorkspaceCacheFresh(detailKey, token) && !isRunningCached) {
      return;
    }
    fetchDetail();
  }, [fetchDetail, detailKey, token]);

  const opp = detail?.opportunity;

  useEffect(() => {
    if (!opp) return;
    if (opp.processingStatus !== 'PENDING' && opp.processingStatus !== 'PROCESSING') return;
    const interval = setInterval(() => fetchDetail(false), 2500);
    return () => clearInterval(interval);
  }, [opp, fetchDetail]);

  useEffect(() => {
    const handleOpportunityUpdate = (e) => {
      const oppId = e.detail?.opportunityId || e.detail?.targetEntity?.entityId;
      if (!oppId || String(oppId) === String(id)) {
        fetchDetail(false);
      }
    };
    window.addEventListener('careerlens:opportunity_updated', handleOpportunityUpdate);
    window.addEventListener('careerlens:processing_completed', handleOpportunityUpdate);
    return () => {
      window.removeEventListener('careerlens:opportunity_updated', handleOpportunityUpdate);
      window.removeEventListener('careerlens:processing_completed', handleOpportunityUpdate);
    };
  }, [id, fetchDetail]);

  const handleRecalculateMatch = async () => {
    setMatchLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/opportunities/${id}/match`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        invalidateWorkspaceCache(['dashboard', 'jobs:', detailKey]);
        await fetchDetail(false);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setMatchLoading(false);
    }
  };

  const handleMatchOverride = async (requiredSkill, matchedCanonical, decision) => {
    try {
      const res = await fetch(`${API_BASE}/api/opportunities/${id}/match-override`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ requiredSkill, matchedCanonical, decision })
      });
      if (res.ok) {
        invalidateWorkspaceCache(['dashboard', 'jobs:', detailKey]);
        await fetchDetail(false);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleStatusChange = async (newStatus) => {
    try {
      const res = await fetch(`${API_BASE}/api/opportunities/${id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status: newStatus })
      });
      if (res.ok) {
        invalidateWorkspaceCache(['dashboard', 'jobs:', detailKey]);
        await fetchDetail(false);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleSaveNotes = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/opportunities/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ notes: notesInput })
      });
      if (res.ok) {
        setNotesSaved(true);
        setTimeout(() => setNotesSaved(false), 2000);
        invalidateWorkspaceCache(['jobs:', detailKey]);
        await fetchDetail(false);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleSaveAppDetails = async (customChecklist = null, customAssessment = null) => {
    try {
      const payload = {
        appliedAt: appliedAtInput || null,
        interviewDate: interviewDateInput || null,
        assessmentDate: assessmentDateInput || assessmentForm.deadline || null,
        preparationChecklist: customChecklist || checklist,
        employerAssessment: customAssessment || assessmentForm
      };
      const res = await fetch(`${API_BASE}/api/opportunities/${id}/application-details`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload)
      });
      if (res.ok) {
        setAppDetailsSaved(true);
        setTimeout(() => setAppDetailsSaved(false), 2000);
        invalidateWorkspaceCache(['jobs:', detailKey]);
        await fetchDetail(false);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleToggleChecklist = (index) => {
    const updated = checklist.map((item, i) =>
      i === index ? { ...item, completed: !item.completed, completedAt: !item.completed ? new Date() : null } : item
    );
    setChecklist(updated);
    handleSaveAppDetails(updated);
  };

  const handleAddChecklist = (e) => {
    e.preventDefault();
    if (!newChecklistText.trim()) return;
    const updated = [...checklist, { label: newChecklistText.trim(), completed: false }];
    setChecklist(updated);
    setNewChecklistText('');
    handleSaveAppDetails(updated);
  };

  const handleSaveMetadataOnly = async (e) => {
    if (e) e.preventDefault();
    try {
      const res = await fetch(`${API_BASE}/api/opportunities/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(editForm)
      });
      if (res.ok) {
        setShowFixEditor(false);
        invalidateWorkspaceCache(['dashboard', 'jobs:', detailKey]);
        await fetchDetail(false);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleSaveAndReprocess = async () => {
    setIsReprocessing(true);
    try {
      const res = await fetch(`${API_BASE}/api/opportunities/${id}/reprocess`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(editForm)
      });
      if (res.ok) {
        setShowFixEditor(false);
        invalidateWorkspaceCache(['dashboard', 'jobs:', detailKey]);
        await fetchDetail(false);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsReprocessing(false);
    }
  };

  const handleQuickReprocess = async () => {
    setIsReprocessing(true);
    try {
      const res = await fetch(`${API_BASE}/api/opportunities/${id}/reprocess`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({})
      });
      if (res.ok) {
        invalidateWorkspaceCache(['dashboard', 'jobs:', detailKey]);
        await fetchDetail(false);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsReprocessing(false);
    }
  };

  const handleUpdateRequirement = async (reqId, payload) => {
    try {
      const res = await fetch(`${API_BASE}/api/opportunities/${id}/requirements/${reqId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload)
      });
      if (res.ok) {
        invalidateWorkspaceCache(['dashboard', 'jobs:', detailKey]);
        await fetchDetail(false);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeleteRequirement = async (reqId) => {
    try {
      const res = await fetch(`${API_BASE}/api/opportunities/${id}/requirements/${reqId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        invalidateWorkspaceCache(['dashboard', 'jobs:', detailKey]);
        await fetchDetail(false);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleToggleArchive = async () => {
    if (!opp) return;
    try {
      const res = await fetch(`${API_BASE}/api/opportunities/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ archived: !opp.archived })
      });
      if (res.ok) {
        invalidateWorkspaceCache(['dashboard', 'jobs:', detailKey]);
        await fetchDetail(false);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleDelete = async () => {
    if (!window.confirm('Delete this opportunity permanently?')) return;
    try {
      const res = await fetch(`${API_BASE}/api/opportunities/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        invalidateWorkspaceCache(['dashboard', 'jobs:', detailKey]);
        navigate('/jobs');
      }
    } catch (err) {
      console.error(err);
    }
  };

  if (loading) {
    return <JobDetailSkeleton />;
  }

  if (error || !opp) {
    return (
      <div className="ws-page">
        <header className="ws-header">
          <div className="cl-header-copy">
            <span className="cl-kicker">Opportunities &amp; Pipeline</span>
            <h1 className="cl-title">Opportunity Unavailable</h1>
            <p className="cl-subtitle">{error || 'Opportunity not found.'}</p>
          </div>
          <div className="cl-header-actions">
            <Link to="/jobs" className="cl-btn cl-btn-primary">
              <ArrowLeft size={15} /> Back to Job Inbox
            </Link>
          </div>
        </header>
      </div>
    );
  }

  const isRunning = opp.processingStatus === 'PENDING' || opp.processingStatus === 'PROCESSING';
  const rawDisplay = opp.rawText || opp.description || '';

  return (
    <div className="ws-page">
      <header className="ws-header">
        <div className="cl-header-copy">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.78rem', marginBottom: '4px' }}>
            <Link to="/jobs" className="cl-btn cl-btn-xs cl-btn-secondary">
              <ArrowLeft size={13} aria-hidden="true" /> Job Inbox
            </Link>
            <span style={{ color: 'var(--line-strong)' }}>/</span>
            <Link to="/dashboard" style={{ color: 'var(--text-muted)', textDecoration: 'none', fontWeight: 500 }}>
              Dashboard
            </Link>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <h1 className="cl-title">{opp.title}</h1>
            <span className="cl-badge cl-badge-neutral">
              {formatSourceLabel(opp.source)}
            </span>
            <span className={`cl-badge ${opp.processingStatus === 'FAILED' ? 'cl-badge-error' : opp.processingStatus === 'COMPLETED' ? 'cl-badge-success' : 'cl-badge-warn'}`}>
              {opp.processingStatus}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap', fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
            <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{opp.company}</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              <MapPin size={13} /> {opp.location || 'Remote / Unspecified'}
            </span>
            <span>Captured {formatShortDate(opp.createdAt)}</span>
            {opp.deadline && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontWeight: 600 }}>
                <Clock size={13} /> Deadline: {opp.deadline}
              </span>
            )}
            {(opp.url || opp.sourceUrl) && (
              <a
                href={opp.url || opp.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="dash-text-link"
                style={{ fontSize: '0.8rem' }}
              >
                Source Posting <ExternalLink size={13} />
              </a>
            )}
            {opp.source === 'EMAIL_INGESTION' && opp.emailMetadata && (opp.emailMetadata.sender || opp.emailMetadata.subject) && (
              <span className="cl-badge cl-badge-neutral" title={opp.emailMetadata.subject || ''}>
                Email: {opp.emailMetadata.sender || 'Forwarded'} {opp.emailMetadata.channel ? `(${opp.emailMetadata.channel.replace(/_/g, ' ')})` : ''}
              </span>
            )}
          </div>
        </div>

        <div className="cl-header-actions" style={{ alignItems: 'center' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)' }}>Pipeline:</span>
            <select
              value={opp.status || 'SAVED'}
              onChange={(e) => handleStatusChange(e.target.value)}
              className="cl-select"
              style={{ inlineSize: 'auto', minBlockSize: '32px', padding: '4px 10px', fontSize: '0.78rem', fontWeight: 600 }}
            >
              {PIPELINE_STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </div>
          <Link
            to={`/readiness?targetType=OPPORTUNITY&targetKey=${opp._id}`}
            className="cl-btn cl-btn-sm cl-btn-secondary"
            style={{ textDecoration: 'none' }}
          >
            <Compass size={13} aria-hidden="true" /> Readiness
          </Link>
          <Link
            to={`/interviews?targetType=OPPORTUNITY&targetKey=${opp._id}`}
            className="cl-btn cl-btn-sm cl-btn-secondary"
            style={{ textDecoration: 'none' }}
          >
            Practice Interview
          </Link>
          <button
            type="button"
            onClick={() => setShowFixEditor((prev) => !prev)}
            className="cl-btn cl-btn-sm cl-btn-secondary"
          >
            <Edit3 size={13} aria-hidden="true" /> {showFixEditor ? 'Close Editor' : 'Edit & Correct'}
          </button>
          <button
            type="button"
            onClick={handleQuickReprocess}
            disabled={isReprocessing || isRunning}
            className="cl-btn cl-btn-sm cl-btn-secondary"
          >
            <RefreshCw size={13} className={isReprocessing || isRunning ? 'animate-spin' : ''} aria-hidden="true" />
            {isRunning ? 'Processing...' : 'Reprocess JD'}
          </button>
          <button
            type="button"
            onClick={handleToggleArchive}
            className="cl-btn cl-btn-sm cl-btn-secondary"
          >
            {opp.archived ? <ArchiveRestore size={13} aria-hidden="true" /> : <Archive size={13} aria-hidden="true" />}
            {opp.archived ? 'Restore' : 'Archive'}
          </button>
          <button
            type="button"
            onClick={handleDelete}
            className="cl-btn cl-btn-sm cl-btn-danger"
          >
            <Trash2 size={13} aria-hidden="true" /> Delete
          </button>
        </div>
      </header>

      <div style={{ padding: '0 28px', marginTop: '12px' }}>
        <div className="cl-lifecycle-stepper" role="navigation" aria-label="Application lifecycle progress">
          {LIFECYCLE_STAGES.map((st, idx) => {
            const normalizedCurrent = opp.status === 'INTERVIEWING' ? 'INTERVIEW' : (opp.status === 'ANALYZING' || opp.status === 'MATCHED') ? 'SAVED' : opp.status;
            const currentStageIndex = LIFECYCLE_STAGES.findIndex((s) => s.id === normalizedCurrent);
            const isCurrent = normalizedCurrent === st.id;
            const isPassed = currentStageIndex > idx && opp.status !== 'REJECTED';
            return (
              <React.Fragment key={st.id}>
                <button
                  type="button"
                  onClick={() => handleStatusChange(st.id)}
                  className={`cl-lifecycle-step ${isCurrent ? 'active' : isPassed ? 'passed' : ''}`}
                  title={`Move status to ${st.label}`}
                >
                  <span className="cl-kanban-stage-dot" style={{ background: st.color }} />
                  <span>{st.label}</span>
                </button>
                {idx < LIFECYCLE_STAGES.length - 1 && (
                  <span className="cl-lifecycle-arrow">&rarr;</span>
                )}
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {((detail.attention?.needsAttention || opp.processingError) || showFixEditor) && (
        <div className="ws-band">
          {(detail.attention?.needsAttention || opp.processingError) && (
            <div style={{
              padding: '10px 14px',
              borderRadius: '4px',
              background: opp.processingStatus === 'FAILED' ? 'var(--status-error-bg)' : 'var(--status-warn-bg)',
              border: opp.processingStatus === 'FAILED' ? '1px solid var(--status-error-border)' : '1px solid var(--status-warn-border)',
              color: opp.processingStatus === 'FAILED' ? 'var(--status-error-text)' : 'var(--status-warn-text)',
              fontSize: '0.8rem',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '12px',
              flexWrap: 'wrap'
            }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <AlertTriangle size={16} />
                {opp.processingError || detail.attention.reason}
              </span>
              {detail.attention?.needsFollowUp ? (
                <button
                  type="button"
                  onClick={() => {
                    const stamp = `[${new Date().toLocaleDateString()}] Follow-up check-in sent to recruiter.`;
                    setNotesInput(prev => prev ? `${prev}\n${stamp}` : stamp);
                  }}
                  className="cl-btn cl-btn-sm cl-btn-secondary"
                >
                  Log Follow-up Note
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowFixEditor(true)}
                  className="cl-btn cl-btn-sm cl-btn-secondary"
                >
                  Correct &amp; Retry
                </button>
              )}
            </div>
          )}

          {showFixEditor && (
            <form onSubmit={handleSaveMetadataOnly} className="ws-subsurface" style={{ display: 'flex', flexDirection: 'column', gap: '12px', background: 'var(--bg-surface-elevated)' }}>
            <h3 style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)' }}>
              Correct Job Details & Source Text
            </h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '10px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '4px' }}>Job Title</label>
                <input
                  type="text"
                  value={editForm.title}
                  onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
                  className="input-flat"
                  style={{ marginBottom: 0, padding: '8px 12px' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '4px' }}>Company</label>
                <input
                  type="text"
                  value={editForm.company}
                  onChange={(e) => setEditForm({ ...editForm, company: e.target.value })}
                  className="input-flat"
                  style={{ marginBottom: 0, padding: '8px 12px' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '4px' }}>Location</label>
                <input
                  type="text"
                  value={editForm.location}
                  onChange={(e) => setEditForm({ ...editForm, location: e.target.value })}
                  className="input-flat"
                  style={{ marginBottom: 0, padding: '8px 12px' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '4px' }}>Deadline</label>
                <input
                  type="text"
                  value={editForm.deadline}
                  onChange={(e) => setEditForm({ ...editForm, deadline: e.target.value })}
                  className="input-flat"
                  style={{ marginBottom: 0, padding: '8px 12px' }}
                />
              </div>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '4px' }}>Source URL</label>
              <input
                type="url"
                value={editForm.url}
                onChange={(e) => setEditForm({ ...editForm, url: e.target.value })}
                className="input-flat"
                style={{ marginBottom: 0, padding: '8px 12px' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '4px' }}>Raw Job Description Text</label>
              <textarea
                rows={6}
                value={editForm.rawText}
                onChange={(e) => setEditForm({ ...editForm, rawText: e.target.value })}
                className="input-flat"
                style={{ marginBottom: 0, padding: '10px 12px', resize: 'vertical' }}
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', flexWrap: 'wrap' }}>
              <button type="submit" className="neu-button" style={{ fontSize: '12px', padding: '8px 16px' }}>
                <Save size={14} /> Save Metadata Only
              </button>
              <button
                type="button"
                onClick={handleSaveAndReprocess}
                disabled={isReprocessing}
                className="neu-button primary"
                style={{ fontSize: '12px', padding: '8px 16px' }}
              >
                <RefreshCw size={14} className={isReprocessing ? 'animate-spin' : ''} /> Save & Reprocess JD
              </button>
            </div>
            </form>
          )}
        </div>
      )}

      <div className="ws-split-shell">
        <div className="ws-split-primary">
          <div className="ws-pane-block" style={{ paddingBottom: '2px' }}>
            <div className="cl-detail-tabs" role="tablist" aria-label="Opportunity details sections">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'match'}
                onClick={() => setActiveTab('match')}
                className={`cl-detail-tab-btn ${activeTab === 'match' ? 'active' : ''}`}
              >
                <Target size={14} />
                <span>Match &amp; Skills Fit</span>
                {((detail.match?.strengths?.length || 0) + (detail.match?.weakAreas?.length || 0) + (detail.match?.missingGaps?.length || 0)) > 0 && (
                  <span className="cl-detail-tab-badge">
                    {(detail.match?.strengths?.length || 0) + (detail.match?.weakAreas?.length || 0) + (detail.match?.missingGaps?.length || 0)}
                  </span>
                )}
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'requirements'}
                onClick={() => setActiveTab('requirements')}
                className={`cl-detail-tab-btn ${activeTab === 'requirements' ? 'active' : ''}`}
              >
                <ListChecks size={14} />
                <span>Role Requirements</span>
                {(opp.requirements?.length || opp.skills?.length || 0) > 0 && (
                  <span className="cl-detail-tab-badge">
                    {opp.requirements?.length || opp.skills?.length || 0}
                  </span>
                )}
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'semantic'}
                onClick={() => setActiveTab('semantic')}
                className={`cl-detail-tab-btn ${activeTab === 'semantic' ? 'active' : ''}`}
              >
                <Sparkles size={14} />
                <span>Semantic Transfer</span>
                {(detail.match?.semanticMatches?.length || 0) > 0 && (
                  <span className="cl-detail-tab-badge">
                    {detail.match?.semanticMatches?.length || 0}
                  </span>
                )}
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'source'}
                onClick={() => setActiveTab('source')}
                className={`cl-detail-tab-btn ${activeTab === 'source' ? 'active' : ''}`}
              >
                <FileText size={14} />
                <span>Source &amp; Runs</span>
                {(detail.runs?.length || 0) > 0 && (
                  <span className="cl-detail-tab-badge">{detail.runs?.length || 0}</span>
                )}
              </button>
            </div>
          </div>

          {activeTab === 'match' && (
            <div className="ws-pane-block">
              <CompatibilityPanel
                matchDetail={detail.match}
                matchLoading={matchLoading}
                fallbackScore={opp.matchScore}
                evidenceLookup={detail.evidenceLookup || {}}
                opportunityId={opp._id}
                onRecalculate={handleRecalculateMatch}
                onMatchOverride={handleMatchOverride}
                onSelectTab={setActiveTab}
              />
            </div>
          )}

          {activeTab === 'requirements' && (
            <div className="ws-pane-block" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                <h2 style={{ fontSize: '0.98rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                  Structured Role Requirements &amp; Specifications
                </h2>
                <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                  Click Required/Preferred to adjust priority and rescore
                </span>
              </div>

              {opp.skills && opp.skills.length > 0 && (
                <div>
                  <h4 style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '8px' }}>
                    Extracted Technical Skills ({opp.skills.length})
                  </h4>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {(opp.normalizedSkills && opp.normalizedSkills.length > 0
                      ? opp.normalizedSkills
                      : opp.skills.map(s => ({ canonical: s, raw: s }))
                    ).map((item, idx) => (
                      <span key={idx} style={{
                        fontSize: '0.76rem',
                        padding: '4px 10px',
                        borderRadius: '6px',
                        background: 'var(--bg-surface-elevated)',
                        border: '1px solid var(--line-subtle)',
                        color: 'var(--text-primary)',
                        fontWeight: 600
                      }}>
                        {item.canonical || item}
                        {item.raw && item.canonical && item.raw.toLowerCase() !== item.canonical.toLowerCase() && (
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 500, marginLeft: '4px' }}>
                            ({item.raw})
                          </span>
                        )}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {opp.nontechnicalSkills && opp.nontechnicalSkills.length > 0 && (
                <div>
                  <h4 style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '8px' }}>
                    Nontechnical &amp; Collaboration Skills ({opp.nontechnicalSkills.length})
                  </h4>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {opp.nontechnicalSkills.map((skill, idx) => (
                      <span key={idx} style={{
                        fontSize: '0.76rem',
                        padding: '4px 10px',
                        borderRadius: '6px',
                        background: 'var(--bg-contrast)',
                        border: '1px solid var(--line-subtle)',
                        color: 'var(--text-primary)',
                        fontWeight: 500
                      }}>
                        {skill}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {((opp.experienceRequirements && opp.experienceRequirements.length > 0) ||
                (opp.educationRequirements && opp.educationRequirements.length > 0) ||
                (opp.responsibilities && opp.responsibilities.length > 0)) && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px' }}>
                  {opp.experienceRequirements && opp.experienceRequirements.length > 0 && (
                    <div style={{ padding: '12px 14px', background: 'var(--bg-surface-elevated)', borderRadius: '8px', border: '1px solid var(--line-subtle)' }}>
                      <h5 style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <Briefcase size={13} /> Experience
                      </h5>
                      <ul style={{ margin: 0, paddingLeft: '16px', fontSize: '0.78rem', color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                        {opp.experienceRequirements.map((exp, i) => <li key={i}>{exp}</li>)}
                      </ul>
                    </div>
                  )}

                  {opp.educationRequirements && opp.educationRequirements.length > 0 && (
                    <div style={{ padding: '12px 14px', background: 'var(--bg-surface-elevated)', borderRadius: '8px', border: '1px solid var(--line-subtle)' }}>
                      <h5 style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <GraduationCap size={13} /> Education
                      </h5>
                      <ul style={{ margin: 0, paddingLeft: '16px', fontSize: '0.78rem', color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                        {opp.educationRequirements.map((edu, i) => <li key={i}>{edu}</li>)}
                      </ul>
                    </div>
                  )}

                  {opp.responsibilities && opp.responsibilities.length > 0 && (
                    <div style={{ padding: '12px 14px', background: 'var(--bg-surface-elevated)', borderRadius: '8px', border: '1px solid var(--line-subtle)', gridColumn: '1 / -1' }}>
                      <h5 style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <BookOpen size={13} /> Responsibilities
                      </h5>
                      <ul style={{ margin: 0, paddingLeft: '16px', fontSize: '0.78rem', color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                        {opp.responsibilities.map((resp, i) => <li key={i}>{resp}</li>)}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              {opp.requirements && opp.requirements.length > 0 ? (
                <div>
                  <h4 style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '8px' }}>
                    Source-Linked Requirements ({opp.requirements.length})
                  </h4>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {opp.requirements.map((req, idx) => {
                      const reqId = req._id || `req-${idx}`;
                      const isQuoteOpen = Boolean(expandedReqQuotes[reqId]);
                      const importance = req.importance || 'REQUIRED';
                      const label = req.canonicalSkill || req.skill || 'Requirement';
                      const nextImportance = importance === 'REQUIRED' ? 'NICE_TO_HAVE' : 'REQUIRED';

                      return (
                        <div key={reqId} style={{
                          padding: '10px 12px',
                          background: 'var(--bg-surface-elevated)',
                          borderRadius: '8px',
                          border: '1px solid var(--line-subtle)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '6px'
                        }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                              <span style={{ fontWeight: 700, fontSize: '0.84rem', color: 'var(--text-primary)' }}>{label}</span>
                              {req.category && (
                                <span style={{ fontSize: '0.66rem', fontWeight: 600, padding: '1px 6px', borderRadius: '4px', background: 'var(--bg-primary)', color: 'var(--text-secondary)' }}>
                                  {req.category.replace(/_/g, ' ')}
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() => req._id && handleUpdateRequirement(req._id, { importance: nextImportance })}
                                style={{
                                  fontSize: '0.66rem',
                                  fontWeight: 700,
                                  padding: '2px 7px',
                                  borderRadius: '4px',
                                  border: 'none',
                                  cursor: req._id ? 'pointer' : 'default',
                                  background: importance === 'REQUIRED' ? 'var(--accent-primary)' : 'var(--bg-secondary)',
                                  color: importance === 'REQUIRED' ? 'var(--text-on-dark)' : 'var(--text-primary)'
                                }}
                              >
                                {importance === 'NICE_TO_HAVE' || importance === 'PREFERRED' ? 'PREFERRED' : 'REQUIRED'}
                              </button>
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              {typeof req.confidence === 'number' && (
                                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                                  {Math.round(req.confidence * 100)}% conf
                                </span>
                              )}
                              {req.userVerified ? (
                                <span style={{ fontSize: '0.66rem', fontWeight: 700, padding: '2px 6px', borderRadius: '4px', background: 'var(--status-success-bg)', color: 'var(--status-success-text)', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                                  <ShieldCheck size={11} /> Verified
                                </span>
                              ) : req.isUncertain && req._id ? (
                                <button
                                  type="button"
                                  onClick={() => handleUpdateRequirement(req._id, { userVerified: true })}
                                  style={{ fontSize: '0.66rem', fontWeight: 700, padding: '2px 6px', borderRadius: '4px', border: '1px solid var(--status-warn-border)', background: 'var(--status-warn-bg)', color: 'var(--status-warn-text)', cursor: 'pointer' }}
                                >
                                  Uncertain • Verify
                                </button>
                              ) : null}

                              {req.supportingText && (
                                <button
                                  type="button"
                                  onClick={() => toggleReqQuote(reqId)}
                                  className="cl-btn cl-btn-xs cl-btn-secondary"
                                  style={{ fontSize: '0.68rem', padding: '2px 6px' }}
                                >
                                  {isQuoteOpen ? 'Hide Quote' : 'Quote ▾'}
                                </button>
                              )}

                              {req._id && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteRequirement(req._id)}
                                  title="Remove requirement"
                                  style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: '2px' }}
                                >
                                  <Trash2 size={12} />
                                </button>
                              )}
                            </div>
                          </div>

                          {isQuoteOpen && req.supportingText && (
                            <div style={{
                              fontSize: '0.74rem',
                              color: 'var(--text-secondary)',
                              padding: '6px 10px',
                              borderLeft: '2px solid var(--accent-status)',
                              background: 'var(--bg-surface)',
                              borderRadius: '0 6px 6px 0',
                              fontStyle: 'italic'
                            }}>
                              "{req.supportingText}"
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  No structured requirements stored for this opportunity yet.
                </p>
              )}
            </div>
          )}

          {activeTab === 'semantic' && (
            <div className="ws-pane-block" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <h2 style={{ fontSize: '0.98rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                  Transferable &amp; Inferred Skill Mappings ({(detail.match?.semanticMatches || []).length})
                </h2>
                <p style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                  Skills in your profile that transfer conceptually to job requirements. Review and confirm valid links or reject inaccurate inferences.
                </p>
              </div>

              {detail.match?.semanticMatches && detail.match.semanticMatches.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {detail.match.semanticMatches.map((sm, idx) => (
                    <div key={idx} style={{
                      padding: '12px 14px',
                      borderRadius: '8px',
                      background: sm.userOverride === 'REJECTED'
                        ? 'rgba(239, 68, 68, 0.08)'
                        : sm.userOverride === 'CONFIRMED'
                        ? 'var(--bg-surface-elevated)'
                        : 'var(--bg-surface-elevated)',
                      border: `1px solid ${sm.userOverride === 'REJECTED' ? 'var(--status-error-border)' : 'var(--line-subtle)'}`,
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '12px',
                      flexWrap: 'wrap'
                    }}>
                      <div style={{ flex: 1, minWidth: '240px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '4px' }}>
                          <span style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                            {sm.matchedCanonical} &rarr; {sm.requiredSkill}
                          </span>
                          <span style={{ fontSize: '0.68rem', fontWeight: 700, padding: '2px 7px', borderRadius: '4px', background: 'var(--bg-primary)', color: 'var(--text-primary)' }}>
                            {Math.round((sm.score || 0) * 100)}% Transfer Fit
                          </span>
                          {sm.matchedEvidenceLevel && (
                            <span style={{ fontSize: '0.68rem', padding: '1px 6px', borderRadius: '4px', background: 'var(--bg-surface)', color: 'var(--text-secondary)', border: '1px solid var(--line-subtle)' }}>
                              Source: {sm.matchedEvidenceLevel}
                            </span>
                          )}
                          {sm.userOverride !== 'NONE' && (
                            <span style={{
                              fontSize: '0.68rem',
                              fontWeight: 700,
                              padding: '2px 7px',
                              borderRadius: '4px',
                              background: sm.userOverride === 'CONFIRMED' ? 'var(--accent-primary)' : 'var(--status-error-bg)',
                              color: sm.userOverride === 'CONFIRMED' ? 'var(--text-on-dark)' : 'var(--status-error-text)',
                              border: sm.userOverride === 'CONFIRMED' ? 'none' : '1px solid var(--status-error-border)'
                            }}>
                              {sm.userOverride === 'CONFIRMED' ? 'Confirmed by You' : 'Rejected by You'}
                            </span>
                          )}
                        </div>

                        <div style={{ height: '4px', width: '100%', maxWidth: '240px', background: 'var(--line-subtle)', borderRadius: '999px', overflow: 'hidden', margin: '4px 0 6px' }}>
                          <div style={{
                            height: '100%',
                            width: `${Math.round((sm.score || 0.4) * 100)}%`,
                            background: sm.userOverride === 'REJECTED' ? '#ef4444' : '#06b6d4',
                            borderRadius: '999px'
                          }} />
                        </div>

                        <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                          {sm.explanation}
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <button
                          type="button"
                          onClick={() => handleMatchOverride(sm.requiredSkill, sm.matchedCanonical, 'CONFIRMED')}
                          style={{
                            padding: '4px 10px',
                            fontSize: '0.74rem',
                            fontWeight: 600,
                            borderRadius: '6px',
                            cursor: 'pointer',
                            border: '1px solid var(--line-strong)',
                            background: sm.userOverride === 'CONFIRMED' ? 'var(--accent-primary)' : 'var(--bg-surface)',
                            color: sm.userOverride === 'CONFIRMED' ? 'var(--text-on-dark)' : 'var(--text-primary)'
                          }}
                        >
                          Confirm Link
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMatchOverride(sm.requiredSkill, sm.matchedCanonical, 'REJECTED')}
                          style={{
                            padding: '4px 10px',
                            fontSize: '0.74rem',
                            fontWeight: 600,
                            borderRadius: '6px',
                            cursor: 'pointer',
                            border: '1px solid var(--line-strong)',
                            background: sm.userOverride === 'REJECTED' ? 'var(--status-error-bg)' : 'var(--bg-surface)',
                            color: sm.userOverride === 'REJECTED' ? 'var(--status-error-text)' : 'var(--text-primary)',
                            borderColor: sm.userOverride === 'REJECTED' ? 'var(--status-error-border)' : 'var(--line-strong)'
                          }}
                        >
                          Reject Link
                        </button>
                        {sm.userOverride !== 'NONE' && (
                          <button
                            type="button"
                            onClick={() => handleMatchOverride(sm.requiredSkill, sm.matchedCanonical, 'NONE')}
                            style={{
                              padding: '4px 8px',
                              fontSize: '0.72rem',
                              borderRadius: '6px',
                              cursor: 'pointer',
                              border: '1px solid var(--line-subtle)',
                              background: 'transparent',
                              color: 'var(--text-muted)'
                            }}
                          >
                            Reset
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ padding: '36px 16px', textAlign: 'center', background: 'var(--bg-surface-elevated)', borderRadius: '8px', border: '1px dashed var(--line-subtle)' }}>
                  <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                    No semantic or indirect skill transfers were identified for this role. Requirements were matched directly against your explicit profile skills.
                  </p>
                </div>
              )}
            </div>
          )}

          {activeTab === 'source' && (
            <div className="ws-pane-block" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <h2 style={{ fontSize: '0.98rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                  Source Posting &amp; Processing Runs
                </h2>
                <p style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                  Raw captured job content, uploaded file artifacts, and automated extraction run records.
                </p>
              </div>

              {detail.sourceDocument && (
                <div className="ws-subsurface" style={{ fontSize: '0.78rem' }}>
                  <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{detail.sourceDocument.fileName}</div>
                  <div style={{ color: 'var(--text-muted)', marginTop: '2px' }}>
                    Type: {detail.sourceDocument.fileType} • Status: {detail.sourceDocument.processingStatus}
                  </div>
                  {detail.sourceDocument.errorDetail && (
                    <div style={{ color: 'var(--status-error-text)', marginTop: '4px' }}>{detail.sourceDocument.errorDetail}</div>
                  )}
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <h4 style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    Captured Job Description Text
                  </h4>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(rawDisplay);
                      setCopiedRawText(true);
                      setTimeout(() => setCopiedRawText(false), 2000);
                    }}
                    className="cl-btn cl-btn-xs cl-btn-secondary"
                    style={{ fontSize: '0.68rem', padding: '2px 8px', gap: '4px' }}
                  >
                    {copiedRawText ? <Check size={11} color="var(--accent-status)" /> : <Copy size={11} />}
                    <span>{copiedRawText ? 'Copied' : 'Copy Text'}</span>
                  </button>
                </div>

                <div className="ws-subsurface" style={{
                  fontSize: '0.76rem',
                  color: 'var(--text-secondary)',
                  lineHeight: 1.55,
                  maxHeight: showFullSourceText ? 'none' : '280px',
                  overflowY: 'auto',
                  whiteSpace: 'pre-wrap',
                  fontFamily: 'inherit'
                }}>
                  {rawDisplay || 'No raw text recorded for this opportunity.'}
                </div>
                {rawDisplay.length > 500 && (
                  <button
                    type="button"
                    onClick={() => setShowFullSourceText(prev => !prev)}
                    className="dash-text-link"
                    style={{ fontSize: '0.74rem', alignSelf: 'flex-start' }}
                  >
                    {showFullSourceText ? 'Collapse source text' : 'Expand full source text'}
                  </button>
                )}
              </div>

              <div>
                <h4 style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '8px' }}>
                  Processing Runs ({(detail.runs || []).length})
                </h4>
                {detail.runs && detail.runs.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {detail.runs.map((run) => (
                      <div key={run._id} className="ws-subsurface" style={{ padding: '8px 12px', fontSize: '0.76rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{run.taskType}</span>
                          <span style={{
                            fontSize: '0.66rem',
                            fontWeight: 700,
                            padding: '1px 6px',
                            borderRadius: '4px',
                            background: run.status === 'FAILED' ? 'var(--status-error-bg)' : run.status === 'COMPLETED' ? 'var(--status-success-bg)' : 'var(--ws-chip-bg)',
                            color: run.status === 'FAILED' ? 'var(--status-error-text)' : run.status === 'COMPLETED' ? 'var(--status-success-text)' : 'var(--text-primary)'
                          }}>
                            {run.status}
                          </span>
                        </div>
                        <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                          Started {formatDateTime(run.createdAt)} {run.attempts ? `• Attempts: ${run.attempts}` : ''}
                        </div>
                        {run.errorDetail && (
                          <div style={{ fontSize: '0.7rem', color: 'var(--status-error-text)', marginTop: '2px' }}>{run.errorDetail}</div>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>No run records stored for this opportunity.</span>
                )}
              </div>
            </div>
          )}
        </div>

        <aside className="ws-split-secondary job-detail-rail">
          <section className="ws-pane-block">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Calendar size={14} /> Application Dates &amp; Milestone
              </h3>
              {appDetailsSaved && (
                <span style={{ fontSize: '0.7rem', color: 'var(--status-success-text)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                  <CheckCircle size={12} /> Saved
                </span>
              )}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '8px', fontSize: '0.76rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '3px' }}>
                  Applied Date
                </label>
                <input
                  type="date"
                  value={appliedAtInput}
                  onChange={(e) => setAppliedAtInput(e.target.value)}
                  className="cl-input"
                  style={{ width: '100%', padding: '5px 8px', fontSize: '0.76rem' }}
                />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '3px' }}>
                    Assessment Date
                  </label>
                  <input
                    type="date"
                    value={assessmentDateInput}
                    onChange={(e) => setAssessmentDateInput(e.target.value)}
                    className="cl-input"
                    style={{ width: '100%', padding: '5px 8px', fontSize: '0.76rem' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '3px' }}>
                    Interview Date
                  </label>
                  <input
                    type="date"
                    value={interviewDateInput}
                    onChange={(e) => setInterviewDateInput(e.target.value)}
                    className="cl-input"
                    style={{ width: '100%', padding: '5px 8px', fontSize: '0.76rem' }}
                  />
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '2px' }}>
                <button
                  type="button"
                  onClick={() => handleSaveAppDetails()}
                  className="cl-btn cl-btn-xs cl-btn-primary"
                  style={{ fontSize: '0.72rem', padding: '4px 10px' }}
                >
                  <Save size={12} /> Save Dates
                </button>
              </div>
            </div>
          </section>

          <section className="ws-pane-block">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <CheckSquare size={14} /> Preparation Checklist
              </h3>
              <span style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)' }}>
                {checklist.filter(c => c.completed).length}/{checklist.length}
              </span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
              {checklist.map((item, idx) => (
                <div
                  key={idx}
                  onClick={() => handleToggleChecklist(idx)}
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '8px',
                    padding: '5px 8px',
                    borderRadius: '6px',
                    background: item.completed ? 'var(--status-success-bg)' : 'var(--bg-surface)',
                    border: `1px solid ${item.completed ? 'var(--status-success-border)' : 'var(--line-subtle)'}`,
                    cursor: 'pointer',
                    fontSize: '0.76rem',
                    transition: 'all 0.12s ease'
                  }}
                >
                  <span style={{ color: item.completed ? 'var(--status-success-text)' : 'var(--text-muted)', marginTop: '1px' }}>
                    {item.completed ? <CheckSquare size={14} /> : <Square size={14} />}
                  </span>
                  <span style={{
                    color: item.completed ? 'var(--text-muted)' : 'var(--text-primary)',
                    textDecoration: item.completed ? 'line-through' : 'none',
                    lineHeight: 1.35,
                    flex: 1
                  }}>
                    {item.label}
                  </span>
                </div>
              ))}
            </div>
            <form onSubmit={handleAddChecklist} style={{ display: 'flex', gap: '6px', marginTop: '2px' }}>
              <input
                type="text"
                placeholder="Add preparation item..."
                value={newChecklistText}
                onChange={(e) => setNewChecklistText(e.target.value)}
                className="cl-input"
                style={{ flex: 1, padding: '4px 8px', fontSize: '0.72rem' }}
              />
              <button type="submit" className="cl-btn cl-btn-xs cl-btn-secondary" style={{ whiteSpace: 'nowrap', fontSize: '0.72rem' }}>
                <Plus size={12} /> Add
              </button>
            </form>
          </section>

          <section className="ws-pane-block">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <CheckCircle size={14} /> Employer Assessment Stage
              </h3>
              <span className="cl-badge cl-badge-neutral" style={{ fontSize: '0.64rem', padding: '1px 5px' }}>
                Company Test
              </span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px', fontSize: '0.74rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.68rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '2px' }}>
                  Platform / Type
                </label>
                <input
                  type="text"
                  placeholder="e.g. HackerRank"
                  value={assessmentForm.platform}
                  onChange={(e) => setAssessmentForm({ ...assessmentForm, platform: e.target.value })}
                  className="cl-input"
                  style={{ width: '100%', padding: '4px 7px', fontSize: '0.72rem' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.68rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '2px' }}>
                  Status
                </label>
                <select
                  value={assessmentForm.status}
                  onChange={(e) => setAssessmentForm({ ...assessmentForm, status: e.target.value })}
                  className="cl-input"
                  style={{ width: '100%', padding: '4px 7px', fontSize: '0.72rem' }}
                >
                  <option value="NOT_STARTED">Not Started</option>
                  <option value="IN_PROGRESS">In Progress</option>
                  <option value="SUBMITTED">Submitted</option>
                  <option value="PASSED">Passed</option>
                  <option value="REJECTED">Did not advance</option>
                </select>
              </div>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.68rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '2px' }}>
                Assessment Portal URL
              </label>
              <input
                type="url"
                placeholder="https://app.codesignal.com/... or test portal link"
                value={assessmentForm.url}
                onChange={(e) => setAssessmentForm({ ...assessmentForm, url: e.target.value })}
                className="cl-input"
                style={{ width: '100%', padding: '4px 7px', fontSize: '0.72rem' }}
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={() => handleSaveAppDetails()}
                className="cl-btn cl-btn-xs cl-btn-secondary"
                style={{ fontSize: '0.72rem', padding: '3px 8px' }}
              >
                <Save size={12} /> Save Assessment
              </button>
            </div>
          </section>

          <section className="ws-pane-block">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--text-primary)' }}>Notes &amp; Application Status</h3>
              {notesSaved && (
                <span style={{ fontSize: '0.7rem', color: 'var(--status-success-text)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                  <CheckCircle size={12} /> Saved
                </span>
              )}
            </div>
            <textarea
              rows={3}
              placeholder="Track recruiter contacts, interview focus topics, referral status, or preparation notes..."
              value={notesInput}
              onChange={(e) => setNotesInput(e.target.value)}
              className="cl-textarea"
              style={{ marginBottom: 0, padding: '8px 10px', fontSize: '0.76rem', resize: 'vertical' }}
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                {detail.application ? `Tracker: ${detail.application.status}` : `Pipeline: ${opp.status}`}
              </span>
              <button type="button" onClick={handleSaveNotes} className="cl-btn cl-btn-xs cl-btn-primary" style={{ fontSize: '0.72rem', padding: '4px 10px' }}>
                <Save size={12} /> Save Notes
              </button>
            </div>
          </section>

          <section className="ws-pane-block">
            <h3 style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <History size={14} /> Stage Audit History ({opp.statusHistory?.length || 0})
            </h3>
            {Array.isArray(opp.statusHistory) && opp.statusHistory.length > 0 ? (
              <div className="cl-timeline" style={{ maxHeight: '240px', overflowY: 'auto' }}>
                {[...opp.statusHistory].reverse().map((entry, idx) => (
                  <div key={idx} className="cl-timeline-entry">
                    <span className="cl-timeline-dot" />
                    <div className="cl-timeline-header">
                      <span className="cl-timeline-stage">
                        {entry.fromStatus ? `${formatStageLabel(entry.fromStatus)} → ` : ''}
                        {formatStageLabel(entry.toStatus)}
                      </span>
                      <span className="cl-timeline-time">{formatDateTime(entry.changedAt)}</span>
                    </div>
                    {entry.note && (
                      <div className="cl-timeline-note">{entry.note}</div>
                    )}
                    <span className="cl-timeline-source">Via {entry.source || 'MANUAL'}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', lineHeight: 1.4 }}>
                No stage transitions recorded yet. Changes made here or via the extension will appear with a complete audit trail.
              </div>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
};

export default JobDetail;

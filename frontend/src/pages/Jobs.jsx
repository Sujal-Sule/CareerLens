import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowRight,
  ArrowUpDown,
  Briefcase,
  CheckCircle,
  Clock,
  Columns3,
  LayoutList,
  Loader2,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2
} from 'lucide-react';
import AddOpportunityModal from '../components/AddOpportunityModal';
import { JobsSkeleton } from '../components/Skeletons';
import {
  API_BASE,
  LIFECYCLE_STAGES,
  PIPELINE_STATUS_OPTIONS,
  SOURCE_LABELS,
  formatShortDate,
  formatSourceLabel,
  getMatchDisplay
} from '../utils/opportunityHelpers';
import {
  getWorkspaceCache,
  invalidateWorkspaceCache,
  isWorkspaceCacheFresh,
  setWorkspaceCache
} from '../utils/workspaceCache';

const PIPELINE_TABS = ['ALL', 'SAVED', 'PREPARING', 'APPLIED', 'ASSESSMENT', 'INTERVIEW', 'OFFER', 'REJECTED'];

const Jobs = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const token = localStorage.getItem('token');

  const [search, setSearch] = useState(searchParams.get('search') || '');
  const [debouncedSearch, setDebouncedSearch] = useState(searchParams.get('search') || '');
  const [statusFilter, setStatusFilter] = useState(searchParams.get('status') || 'ALL');
  const [processingFilter, setProcessingFilter] = useState(searchParams.get('processingStatus') || 'ALL');
  const [sourceFilter, setSourceFilter] = useState(searchParams.get('source') || 'ALL');
  const [attentionOnly, setAttentionOnly] = useState(searchParams.get('attention') === 'true');
  const [followUpOnly, setFollowUpOnly] = useState(searchParams.get('followUp') === 'true');
  const [showArchived, setShowArchived] = useState(false);
  const [sortBy, setSortBy] = useState('createdAt');
  const [order, setOrder] = useState('desc');
  const [page, setPage] = useState(1);
  const [viewMode, setViewMode] = useState(() => localStorage.getItem('careerlens:jobs_view') || 'list');

  const handleSetViewMode = (mode) => {
    setViewMode(mode);
    localStorage.setItem('careerlens:jobs_view', mode);
  };

  const initialQueryParams = new URLSearchParams();
  if (debouncedSearch.trim()) initialQueryParams.set('search', debouncedSearch.trim());
  if (statusFilter !== 'ALL') initialQueryParams.set('status', statusFilter);
  if (processingFilter !== 'ALL') initialQueryParams.set('processingStatus', processingFilter);
  if (sourceFilter !== 'ALL') initialQueryParams.set('source', sourceFilter);
  if (attentionOnly) initialQueryParams.set('attentionOnly', 'true');
  if (followUpOnly) initialQueryParams.set('needsFollowUp', 'true');
  initialQueryParams.set('archived', showArchived ? 'true' : 'false');
  initialQueryParams.set('sortBy', sortBy);
  initialQueryParams.set('order', order);
  initialQueryParams.set('page', viewMode === 'board' ? '1' : String(page));
  initialQueryParams.set('limit', viewMode === 'board' ? '100' : '20');
  const queryKey = `jobs:${initialQueryParams.toString()}`;
  const cachedInbox = getWorkspaceCache(queryKey, token)?.data || null;

  const [opportunities, setOpportunities] = useState(() => cachedInbox?.opportunities || []);
  const [facets, setFacets] = useState(
    () => cachedInbox?.facets || { totalAll: 0, attentionCount: 0, failedCount: 0, staleCount: 0, needsFollowUpCount: 0, byProcessingStatus: {} }
  );
  const [pagination, setPagination] = useState(() => cachedInbox?.pagination || { total: 0, page: 1, limit: 20, totalPages: 1 });
  const [initialLoading, setInitialLoading] = useState(() => !cachedInbox);
  const [fetching, setFetching] = useState(false);
  const [actionMessage, setActionMessage] = useState('');

  const [showAddModal, setShowAddModal] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [draggedJobId, setDraggedJobId] = useState(null);
  const [dragOverStage, setDragOverStage] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);

  const fetchInbox = useCallback(async () => {
    setFetching(true);
    try {
      const qs = queryKey.slice('jobs:'.length);
      const res = await fetch(`${API_BASE}/api/opportunities?${qs}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        const nextOpps = data.opportunities || [];
        const nextFacets = data.facets || { totalAll: 0, attentionCount: 0, failedCount: 0, staleCount: 0, byProcessingStatus: {} };
        const nextPagination = data.pagination || { total: 0, page: 1, limit: 20, totalPages: 1 };
        setOpportunities(nextOpps);
        setFacets(nextFacets);
        setPagination(nextPagination);
        setWorkspaceCache(queryKey, {
          opportunities: nextOpps,
          facets: nextFacets,
          pagination: nextPagination
        }, token);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setFetching(false);
      setInitialLoading(false);
    }
  }, [token, queryKey]);

  useEffect(() => {
    const entry = getWorkspaceCache(queryKey, token)?.data;
    if (entry) {
      setOpportunities(entry.opportunities || []);
      setFacets(entry.facets || { totalAll: 0, attentionCount: 0, failedCount: 0, staleCount: 0, byProcessingStatus: {} });
      setPagination(entry.pagination || { total: 0, page: 1, limit: 20, totalPages: 1 });
      setInitialLoading(false);
    }
    const hasPendingCached = (entry?.opportunities || []).some(
      (opp) => opp.processingStatus === 'PENDING' || opp.processingStatus === 'PROCESSING'
    );
    if (isWorkspaceCacheFresh(queryKey, token) && !hasPendingCached) {
      return;
    }
    fetchInbox();
  }, [fetchInbox, queryKey, token]);

  useEffect(() => {
    const hasPending = opportunities.some(
      (opp) => opp.processingStatus === 'PENDING' || opp.processingStatus === 'PROCESSING'
    );
    if (!hasPending) return;
    const interval = setInterval(fetchInbox, 3000);
    return () => clearInterval(interval);
  }, [opportunities, fetchInbox]);

  useEffect(() => {
    const handleOpportunityUpdate = () => {
      fetchInbox();
    };
    window.addEventListener('careerlens:opportunity_updated', handleOpportunityUpdate);
    window.addEventListener('careerlens:processing_completed', handleOpportunityUpdate);
    window.addEventListener('careerlens:processing_failed', handleOpportunityUpdate);
    return () => {
      window.removeEventListener('careerlens:opportunity_updated', handleOpportunityUpdate);
      window.removeEventListener('careerlens:processing_completed', handleOpportunityUpdate);
      window.removeEventListener('careerlens:processing_failed', handleOpportunityUpdate);
    };
  }, [fetchInbox]);

  const handleStatusChange = async (oppId, nextStatus) => {
    const prevOpps = opportunities;
    setOpportunities((curr) =>
      curr.map((item) => (String(item._id) === String(oppId) ? { ...item, status: nextStatus } : item))
    );
    try {
      const res = await fetch(`${API_BASE}/api/opportunities/${oppId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status: nextStatus })
      });
      if (!res.ok) {
        setOpportunities(prevOpps);
        return;
      }
      invalidateWorkspaceCache(['dashboard', 'jobs:', `jobDetail:${oppId}`]);
      await fetchInbox();
    } catch (err) {
      setOpportunities(prevOpps);
      console.error(err);
    }
  };

  const handleToggleArchive = async (oppId, currentArchived) => {
    try {
      const res = await fetch(`${API_BASE}/api/opportunities/${oppId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ archived: !currentArchived })
      });
      if (res.ok) {
        setActionMessage(!currentArchived ? 'Opportunity archived.' : 'Opportunity restored to active inbox.');
        invalidateWorkspaceCache(['dashboard', 'jobs:', `jobDetail:${oppId}`]);
        await fetchInbox();
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleRetryOne = async (oppId) => {
    try {
      const res = await fetch(`${API_BASE}/api/opportunities/${oppId}/reprocess`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        setActionMessage('Queued opportunity for reprocessing.');
        invalidateWorkspaceCache(['dashboard', 'jobs:', `jobDetail:${oppId}`]);
        await fetchInbox();
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleDelete = async (oppId) => {
    if (!window.confirm('Delete this opportunity and its compatibility history?')) return;
    try {
      const res = await fetch(`${API_BASE}/api/opportunities/${oppId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        invalidateWorkspaceCache(['dashboard', 'jobs:', `jobDetail:${oppId}`]);
        await fetchInbox();
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleRetryAllFailed = async () => {
    setBulkBusy(true);
    try {
      const res = await fetch(`${API_BASE}/api/opportunities/reprocess-failed`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        setActionMessage(`Queued ${data.queuedCount} failed opportunity extraction(s) for retry.`);
        invalidateWorkspaceCache(['dashboard', 'jobs:', 'jobDetail:']);
        await fetchInbox();
      }
    } catch (err) {
      console.error(err);
    } finally {
      setBulkBusy(false);
    }
  };

  const handleRefreshStale = async () => {
    setBulkBusy(true);
    try {
      const res = await fetch(`${API_BASE}/api/opportunities/recompute-stale`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        setActionMessage(`Recomputed ${data.recomputedCount} stale compatibility match(es).`);
        invalidateWorkspaceCache(['dashboard', 'jobs:', 'jobDetail:']);
        await fetchInbox();
      }
    } catch (err) {
      console.error(err);
    } finally {
      setBulkBusy(false);
    }
  };

  const toggleAttentionFilter = () => {
    const next = !attentionOnly;
    setAttentionOnly(next);
    setPage(1);
    const nextParams = new URLSearchParams(searchParams);
    if (next) nextParams.set('attention', 'true');
    else nextParams.delete('attention');
    setSearchParams(nextParams);
  };

  const resetFilters = () => {
    setSearch('');
    setStatusFilter('ALL');
    setProcessingFilter('ALL');
    setSourceFilter('ALL');
    setAttentionOnly(false);
    setFollowUpOnly(false);
    setShowArchived(false);
    setPage(1);
  };

  if (initialLoading) {
    return <JobsSkeleton />;
  }

  const handlePipelineTabKeyDown = (e, idx) => {
    let nextIdx = null;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % PIPELINE_TABS.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + PIPELINE_TABS.length) % PIPELINE_TABS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = PIPELINE_TABS.length - 1;
    if (nextIdx !== null) {
      e.preventDefault();
      setStatusFilter(PIPELINE_TABS[nextIdx]);
      setPage(1);
      const buttons = e.currentTarget.parentElement?.querySelectorAll('[role="tab"]');
      buttons?.[nextIdx]?.focus();
    }
  };

  return (
    <div className="ws-page">
      <header className="ws-header">
        <div className="cl-header-copy">
          <span className="cl-kicker">Opportunities &amp; Pipeline</span>
          <h1 className="cl-title">Job Inbox</h1>
          <p className="cl-subtitle">
            Search, filter, diagnose extraction gaps, and inspect evidence-backed fit scores across saved opportunities.
          </p>
        </div>

        <div className="cl-header-actions">
          {facets.failedCount > 0 && (
            <button
              type="button"
              onClick={handleRetryAllFailed}
              disabled={bulkBusy}
              className="cl-btn cl-btn-danger"
            >
              <RefreshCw size={14} className={bulkBusy ? 'animate-spin' : ''} aria-hidden="true" />
              Retry Failed ({facets.failedCount})
            </button>
          )}
          {facets.staleCount > 0 && (
            <button
              type="button"
              onClick={handleRefreshStale}
              disabled={bulkBusy}
              className="cl-btn cl-btn-secondary"
              style={{ borderColor: 'var(--status-warn-border)', color: 'var(--status-warn-text)', background: 'var(--status-warn-bg)' }}
            >
              <Sparkles size={14} aria-hidden="true" />
              Refresh Stale ({facets.staleCount})
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="cl-btn cl-btn-primary"
          >
            <Plus size={15} aria-hidden="true" /> Add Opportunity
          </button>
        </div>
      </header>

      {actionMessage && (
        <div role="status" className="dash-notice">
          <span>{actionMessage}</span>
          <button
            type="button"
            onClick={() => setActionMessage('')}
            style={{ background: 'none', border: 'none', cursor: 'pointer', fontWeight: 600, color: 'var(--text-primary)', fontSize: '0.78rem' }}
          >
            Dismiss
          </button>
        </div>
      )}

      <section aria-label="Job inbox summary" className="ws-metrics-strip">
        <div className="ws-metric-cell">
          <span className="cl-metric-label">Active Opportunities</span>
          <span className="cl-metric-value">{facets.totalAll}</span>
        </div>
        <div className="ws-metric-cell">
          <span className="cl-metric-label">Analyzed &amp; Ready</span>
          <span className="cl-metric-value" style={{ color: 'var(--accent-status)' }}>
            {facets.byProcessingStatus?.COMPLETED || 0}
          </span>
        </div>
        <div
          className="ws-metric-cell"
          style={{ background: facets.attentionCount > 0 ? 'var(--status-warn-bg)' : undefined }}
        >
          <span className="cl-metric-label">Needs Attention</span>
          <span
            className="cl-metric-value"
            style={{ color: facets.failedCount > 0 ? 'var(--status-error-text)' : 'var(--text-primary)' }}
          >
            {facets.attentionCount}
          </span>
        </div>
        <div className="ws-metric-cell">
          <span className="cl-metric-label">Queued / Running</span>
          <span className="cl-metric-value">
            {(facets.byProcessingStatus?.PENDING || 0) + (facets.byProcessingStatus?.PROCESSING || 0)}
          </span>
        </div>
      </section>

      <div className="ws-tabs-band">
        <div className="ws-tabs-row" role="tablist" aria-label="Filter by pipeline stage">
          {PIPELINE_TABS.map((st, idx) => {
            const isSelected = statusFilter === st;
            return (
              <button
                key={st}
                type="button"
                role="tab"
                aria-selected={isSelected}
                tabIndex={isSelected ? 0 : -1}
                onClick={() => { setStatusFilter(st); setPage(1); }}
                onKeyDown={(e) => handlePipelineTabKeyDown(e, idx)}
                className={`ws-tab ${isSelected ? 'active' : ''}`}
              >
                {st === 'ALL' ? 'All Stages' : st.charAt(0) + st.slice(1).toLowerCase()}
              </button>
            );
          })}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', paddingBlock: '8px' }}>
          <button
            type="button"
            onClick={toggleAttentionFilter}
            className="cl-btn cl-btn-sm"
            style={{
              borderColor: attentionOnly ? 'var(--status-error-border)' : 'var(--ws-btn-border)',
              background: attentionOnly ? 'var(--status-error-bg)' : 'var(--ws-btn-bg)',
              color: attentionOnly ? 'var(--status-error-text)' : 'var(--text-primary)'
            }}
          >
            Needs Attention ({facets.attentionCount})
          </button>

          <button
            type="button"
            onClick={() => { setFollowUpOnly((v) => !v); setPage(1); }}
            className="cl-btn cl-btn-sm"
            style={{
              borderColor: followUpOnly ? 'var(--status-warn-border)' : 'var(--ws-btn-border)',
              background: followUpOnly ? 'var(--status-warn-bg)' : 'var(--ws-btn-bg)',
              color: followUpOnly ? 'var(--status-warn-text)' : 'var(--text-primary)'
            }}
          >
            Follow-up Due ({facets.needsFollowUpCount || 0})
          </button>

          <button
            type="button"
            onClick={() => { setShowArchived((v) => !v); setPage(1); }}
            className="cl-btn cl-btn-sm"
            style={{
              borderColor: showArchived ? 'var(--accent-primary)' : 'var(--ws-btn-border)',
              background: showArchived ? 'var(--accent-primary)' : 'var(--ws-btn-bg)',
              color: showArchived ? 'var(--text-on-dark)' : 'var(--text-secondary)'
            }}
          >
            {showArchived ? 'Viewing Archived' : 'Show Archived'}
          </button>
        </div>
      </div>

      <div className="ws-band">
        <div className="ws-toolbar-row">
          <div className="cl-search-wrap">
            <Search size={15} className="cl-search-icon" aria-hidden="true" />
            <input
              type="text"
              aria-label="Search opportunities"
              placeholder="Search title, employer, skills, location..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="cl-input cl-search-input"
            />
          </div>

          <select
            aria-label="Filter by processing status"
            value={processingFilter}
            onChange={(e) => { setProcessingFilter(e.target.value); setPage(1); }}
            className="cl-select"
            style={{ inlineSize: 'auto', minInlineSize: '155px' }}
          >
            <option value="ALL">All Processing States</option>
            <option value="COMPLETED">Completed</option>
            <option value="PROCESSING">Processing</option>
            <option value="PENDING">Pending</option>
            <option value="FAILED">Failed</option>
          </select>

          <select
            aria-label="Filter by source"
            value={sourceFilter}
            onChange={(e) => { setSourceFilter(e.target.value); setPage(1); }}
            className="cl-select"
            style={{ inlineSize: 'auto', minInlineSize: '135px' }}
          >
            <option value="ALL">All Sources</option>
            {Object.entries(SOURCE_LABELS).map(([key, label]) => (
              <option key={key} value={key}>{label}</option>
            ))}
          </select>

          <select
            aria-label="Sort opportunities"
            value={sortBy}
            onChange={(e) => { setSortBy(e.target.value); setPage(1); }}
            className="cl-select"
            style={{ inlineSize: 'auto', minInlineSize: '150px' }}
          >
            <option value="createdAt">Sort: Capture Date</option>
            <option value="matchScore">Sort: Match Result</option>
            <option value="deadline">Sort: Deadline</option>
            <option value="company">Sort: Employer</option>
            <option value="title">Sort: Title</option>
            <option value="updatedAt">Sort: Last Updated</option>
          </select>

          <button
            type="button"
            onClick={() => setOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'))}
            className="cl-btn cl-btn-secondary"
            title="Toggle sort direction"
          >
            <ArrowUpDown size={13} aria-hidden="true" /> {order.toUpperCase()}
          </button>

          <div className="cl-view-switcher" role="radiogroup" aria-label="View layout">
            <button
              type="button"
              role="radio"
              aria-checked={viewMode === 'list'}
              onClick={() => handleSetViewMode('list')}
              className={`cl-view-btn ${viewMode === 'list' ? 'active' : ''}`}
              title="List View"
            >
              <LayoutList size={13} />
              <span>List</span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={viewMode === 'board'}
              onClick={() => handleSetViewMode('board')}
              className={`cl-view-btn ${viewMode === 'board' ? 'active' : ''}`}
              title="Board View"
            >
              <Columns3 size={13} />
              <span>Board</span>
            </button>
          </div>
        </div>
      </div>

      {fetching && opportunities.length === 0 ? (
        <div className="ws-list-shell">
          {[0, 1, 2, 3].map((idx) => (
            <div key={idx} className="ws-list-row">
              <div className="ws-list-row-inner">
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flex: 1 }}>
                  <div className="skeleton-line" style={{ width: 36, height: 36, borderRadius: 4 }} />
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
                    <div className="skeleton-line" style={{ width: '40%', height: 14 }} />
                    <div className="skeleton-line" style={{ width: '58%', height: 11 }} />
                  </div>
                </div>
                <div className="skeleton-line" style={{ width: 120, height: 28, borderRadius: 4 }} />
              </div>
            </div>
          ))}
        </div>
      ) : opportunities.length === 0 ? (
        <div className="ws-single-pane" style={{ alignItems: 'center', justifyContent: 'center', textAlign: 'center', gap: '12px', paddingBlock: '56px' }}>
          <Briefcase size={30} color="var(--text-muted)" aria-hidden="true" />
          <h2 style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--text-primary)' }}>
            No matching opportunities
          </h2>
          <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', maxWidth: '460px' }}>
            {debouncedSearch || statusFilter !== 'ALL' || attentionOnly || showArchived
              ? 'No saved opportunities match your active search or filter criteria.'
              : 'Add a job description URL, paste text, or upload a PDF/DOCX/screenshot to start tracking opportunities.'}
          </p>
          <div style={{ display: 'flex', gap: '10px', marginTop: '6px' }}>
            {(debouncedSearch || statusFilter !== 'ALL' || attentionOnly || showArchived) && (
              <button type="button" onClick={resetFilters} className="cl-btn cl-btn-secondary">
                Clear Filters
              </button>
            )}
            <button type="button" onClick={() => setShowAddModal(true)} className="cl-btn cl-btn-primary">
              <Plus size={14} aria-hidden="true" /> Add Opportunity
            </button>
          </div>
        </div>
      ) : viewMode === 'board' ? (
        <div className="cl-kanban-board">
          {LIFECYCLE_STAGES.map((stage) => {
            const normalizeBoardStatus = (statusVal) => {
              if (statusVal === 'INTERVIEWING') return 'INTERVIEW';
              if (statusVal === 'ANALYZING' || statusVal === 'MATCHED' || statusVal === 'DISCOVERED') return 'SAVED';
              return statusVal || 'SAVED';
            };
            const columnOpps = opportunities.filter((o) => normalizeBoardStatus(o.status) === stage.id);

            return (
              <div
                key={stage.id}
                className={`cl-kanban-column ${dragOverStage === stage.id ? 'is-drag-over' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragOverStage !== stage.id) {
                    setDragOverStage(stage.id);
                  }
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget)) {
                    setDragOverStage((prev) => (prev === stage.id ? '' : prev));
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const droppedId = e.dataTransfer.getData('text/plain') || draggedJobId;
                  setDragOverStage('');
                  setDraggedJobId(null);
                  if (!droppedId) return;
                  const droppedOpp = opportunities.find((item) => String(item._id) === String(droppedId));
                  if (droppedOpp && normalizeBoardStatus(droppedOpp.status) !== stage.id) {
                    handleStatusChange(droppedId, stage.id);
                  }
                }}
              >
                <div className="cl-kanban-column-head">
                  <div className="cl-kanban-column-title">
                    <span className="cl-kanban-stage-dot" style={{ background: stage.color }} />
                    <span>{stage.label}</span>
                  </div>
                  <span className="cl-kanban-count-pill">{columnOpps.length}</span>
                </div>

                <div className="cl-kanban-column-body">
                  {columnOpps.length === 0 ? (
                    <div className="cl-kanban-empty">No opportunities in {stage.label.toLowerCase()}</div>
                  ) : (
                    columnOpps.map((opp) => {
                      const matchDisplay = getMatchDisplay(opp);
                      const isDraggingCard = String(draggedJobId) === String(opp._id);
                      return (
                        <div
                          key={opp._id}
                          draggable
                          onDragStart={(e) => {
                            setDraggedJobId(opp._id);
                            e.dataTransfer.effectAllowed = 'move';
                            e.dataTransfer.setData('text/plain', String(opp._id));
                          }}
                          onDragEnd={() => {
                            setDraggedJobId(null);
                            setDragOverStage('');
                          }}
                          className={`cl-kanban-card ${isDraggingCard ? 'is-dragging' : ''}`}
                        >
                          <div className="cl-kanban-card-top">
                            <div style={{ flex: 1, minInlineSize: 0 }}>
                              <Link to={`/jobs/${opp._id}`} className="cl-kanban-card-title">
                                {opp.title || 'Untitled Opportunity'}
                              </Link>
                              <span className="cl-kanban-card-company">{opp.company || 'Unknown Employer'}</span>
                            </div>
                            <span
                              style={{
                                fontSize: '0.84rem',
                                fontWeight: 700,
                                fontVariantNumeric: 'tabular-nums',
                                color: matchDisplay.tone === 'accent'
                                  ? 'var(--accent-status)'
                                  : matchDisplay.tone === 'danger'
                                  ? 'var(--status-error-text)'
                                  : 'var(--text-muted)'
                              }}
                            >
                              {matchDisplay.label}
                            </span>
                          </div>

                          <div className="cl-kanban-card-tags">
                            <span><MapPin size={11} style={{ display: 'inline', verticalAlign: '-1px' }} /> {opp.location || 'Remote'}</span>
                            <span className="cl-badge cl-badge-neutral" style={{ fontSize: '0.68rem', padding: '1px 5px' }}>{formatSourceLabel(opp.source)}</span>
                            {opp.deadline && (
                              <span><Clock size={11} style={{ display: 'inline', verticalAlign: '-1px' }} /> {opp.deadline}</span>
                            )}
                            {opp.appliedAt && (
                              <span style={{ color: 'var(--accent-status)' }}>Applied: {formatShortDate(opp.appliedAt)}</span>
                            )}
                            {opp.interviewDate && (
                              <span style={{ color: 'var(--status-warn-text)', fontWeight: 600 }}>Interview: {formatShortDate(opp.interviewDate)}</span>
                            )}
                            {opp.assessmentDate && (
                              <span style={{ color: '#A855F7', fontWeight: 600 }}>Assessment: {formatShortDate(opp.assessmentDate)}</span>
                            )}
                          </div>

                          {opp.attention?.needsFollowUp && (
                            <div style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              fontSize: '0.68rem',
                              fontWeight: 700,
                              padding: '2px 6px',
                              borderRadius: '4px',
                              background: 'var(--status-warn-bg)',
                              color: 'var(--status-warn-text)',
                              border: '1px solid var(--status-warn-border)',
                              marginTop: '5px'
                            }} title={opp.attention.reason}>
                              <AlertCircle size={10} /> Follow-up Due ({opp.attention.staleDays}d)
                            </div>
                          )}

                          <div className="cl-kanban-card-footer">
                            <select
                              aria-label={`Change stage for ${opp.title}`}
                              value={opp.status || 'SAVED'}
                              onChange={(e) => handleStatusChange(opp._id, e.target.value)}
                              className="cl-kanban-select"
                            >
                              {PIPELINE_STATUS_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>{opt.label}</option>
                              ))}
                            </select>

                            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                              <Link
                                to={`/jobs/${opp._id}`}
                                className="cl-icon-btn"
                                title="Inspect details"
                              >
                                <ArrowRight size={13} />
                              </Link>
                              <button
                                type="button"
                                onClick={() => handleToggleArchive(opp._id, Boolean(opp.archived))}
                                className="cl-icon-btn"
                                title={opp.archived ? 'Restore' : 'Archive'}
                              >
                                {opp.archived ? <ArchiveRestore size={13} /> : <Archive size={13} />}
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="ws-list-shell">
          {opportunities.map((opp) => {
            const matchDisplay = getMatchDisplay(opp);
            const isProcessing = opp.processingStatus === 'PENDING' || opp.processingStatus === 'PROCESSING';
            const isFailed = opp.processingStatus === 'FAILED';
            const isIncomplete = opp.processingStatus === 'COMPLETED' && opp.extractionQuality?.status === 'INCOMPLETE';

            return (
              <div key={opp._id} className="ws-list-row">
                <div className="ws-list-row-inner">
                  <div style={{ display: 'flex', gap: '12px', flex: '1 1 360px', minInlineSize: 0 }}>
                    <div className="cl-monogram">
                      {(opp.company || opp.title || 'JB').substring(0, 2).toUpperCase()}
                    </div>

                    <div style={{ minInlineSize: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '7px', flexWrap: 'wrap' }}>
                        <Link
                          to={`/jobs/${opp._id}`}
                          style={{
                            fontSize: '0.925rem',
                            fontWeight: 600,
                            color: 'var(--text-primary)',
                            textDecoration: 'none'
                          }}
                        >
                          {opp.title || 'Untitled Opportunity'}
                        </Link>
                        <span className="cl-badge cl-badge-neutral">{formatSourceLabel(opp.source)}</span>
                        {isProcessing && (
                          <span className="cl-badge cl-badge-accent">
                            <Loader2 size={11} className="animate-spin" aria-hidden="true" /> {opp.processingStatus}
                          </span>
                        )}
                        {isFailed && (
                          <span className="cl-badge cl-badge-error">
                            <AlertTriangle size={11} aria-hidden="true" /> Failed
                          </span>
                        )}
                        {!isFailed && opp.processingStatus === 'COMPLETED' && !isIncomplete && (
                          <span className="cl-badge cl-badge-success">
                            <CheckCircle size={11} aria-hidden="true" /> Ready
                          </span>
                        )}
                        {isIncomplete && (
                          <span className="cl-badge cl-badge-warn">Incomplete Extraction</span>
                        )}
                        {opp.matchSummary?.sparseEvidenceWarning && (
                          <span className="cl-badge cl-badge-warn">Sparse Evidence</span>
                        )}
                        {opp.matchSummary?.isStale && (
                          <span className="cl-badge cl-badge-warn">Stale Match</span>
                        )}
                        {opp.attention?.needsFollowUp && (
                          <span className="cl-badge cl-badge-warn" title={opp.attention.reason}>
                            <AlertCircle size={11} aria-hidden="true" /> Follow-up Due ({opp.attention.staleDays}d)
                          </span>
                        )}
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
                        <span style={{ fontWeight: 500, color: 'var(--text-primary)' }}>
                          {opp.company || 'Unknown Employer'}
                        </span>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                          <MapPin size={12} aria-hidden="true" /> {opp.location || 'Remote / Unspecified'}
                        </span>
                        <span>Captured {formatShortDate(opp.createdAt)}</span>
                        {opp.deadline && (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', color: 'var(--text-primary)', fontWeight: 500 }}>
                            <Clock size={12} aria-hidden="true" /> Due {opp.deadline}
                          </span>
                        )}
                        {opp.appliedAt && (
                          <span style={{ color: 'var(--accent-status)' }}>Applied {formatShortDate(opp.appliedAt)}</span>
                        )}
                        {opp.interviewDate && (
                          <span style={{ color: 'var(--status-warn-text)', fontWeight: 600 }}>Interview {formatShortDate(opp.interviewDate)}</span>
                        )}
                      </div>

                      {opp.skills && opp.skills.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', marginTop: '8px' }}>
                          {opp.skills.slice(0, 8).map((skill, idx) => (
                            <span key={idx} className="cl-tag" style={{ fontSize: '0.72rem', padding: '2px 7px' }}>
                              {skill}
                            </span>
                          ))}
                          {opp.skills.length > 8 && (
                            <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', alignSelf: 'center' }}>
                              +{opp.skills.length - 8} more
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', flexShrink: 0 }}>
                    <div style={{ textAlign: 'right', minInlineSize: '64px' }}>
                      <div
                        style={{
                          fontSize: '1.05rem',
                          fontWeight: 600,
                          fontVariantNumeric: 'tabular-nums',
                          color: matchDisplay.tone === 'accent'
                            ? 'var(--accent-status)'
                            : matchDisplay.tone === 'danger'
                            ? 'var(--status-error-text)'
                            : matchDisplay.tone === 'muted'
                            ? 'var(--text-muted)'
                            : 'var(--text-primary)'
                        }}
                      >
                        {matchDisplay.label}
                      </div>
                      <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                        Fit Index
                      </div>
                    </div>

                    <select
                      aria-label={`Pipeline status for ${opp.title || 'opportunity'}`}
                      value={opp.status || 'SAVED'}
                      onChange={(e) => handleStatusChange(opp._id, e.target.value)}
                      className="cl-select"
                      style={{ inlineSize: 'auto', minBlockSize: '32px', padding: '4px 9px', fontSize: '0.78rem', fontWeight: 500 }}
                    >
                      {PIPELINE_STATUS_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>

                    <Link
                      to={`/jobs/${opp._id}`}
                      className="cl-btn cl-btn-sm cl-btn-secondary"
                    >
                      Inspect <ArrowRight size={12} aria-hidden="true" />
                    </Link>

                    <button
                      type="button"
                      onClick={() => handleToggleArchive(opp._id, Boolean(opp.archived))}
                      aria-label={opp.archived ? 'Restore opportunity' : 'Archive opportunity'}
                      title={opp.archived ? 'Restore to active inbox' : 'Archive opportunity'}
                      className="cl-icon-btn"
                    >
                      {opp.archived ? <ArchiveRestore size={14} aria-hidden="true" /> : <Archive size={14} aria-hidden="true" />}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDelete(opp._id)}
                      aria-label={`Delete ${opp.title || 'opportunity'}`}
                      title="Delete opportunity"
                      className="cl-icon-btn danger"
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {opp.attention?.needsAttention && (
                  <div
                    style={{
                      marginTop: '10px',
                      padding: '8px 12px',
                      borderRadius: '4px',
                      background: isFailed ? 'var(--status-error-bg)' : 'var(--status-warn-bg)',
                      border: isFailed ? '1px solid var(--status-error-border)' : '1px solid var(--status-warn-border)',
                      color: isFailed ? 'var(--status-error-text)' : 'var(--status-warn-text)',
                      fontSize: '0.78rem',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '10px',
                      flexWrap: 'wrap'
                    }}
                  >
                    <span>{opp.attention.reason}</span>
                    <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                      <Link
                        to={`/jobs/${opp._id}?fix=1`}
                        style={{ fontWeight: 600, color: 'inherit', textDecoration: 'underline' }}
                      >
                        Edit &amp; Fix
                      </Link>
                      {isFailed && (
                        <button
                          type="button"
                          onClick={() => handleRetryOne(opp._id)}
                          style={{ background: 'none', border: 'none', fontWeight: 600, color: 'inherit', textDecoration: 'underline', cursor: 'pointer', fontFamily: 'inherit', fontSize: 'inherit' }}
                        >
                          Quick Retry
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {pagination.totalPages > 1 && (
        <div className="ws-pagination-bar">
          <span>Showing page {pagination.page} of {pagination.totalPages} ({pagination.total} opportunities)</span>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              type="button"
              disabled={pagination.page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="cl-btn cl-btn-sm cl-btn-secondary"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="cl-btn cl-btn-sm cl-btn-secondary"
            >
              Next
            </button>
          </div>
        </div>
      )}

      <AddOpportunityModal
        isOpen={showAddModal}
        onClose={() => setShowAddModal(false)}
        onIngested={() => {
          invalidateWorkspaceCache(['dashboard', 'jobs:', 'jobDetail:']);
          fetchInbox();
        }}
      />
    </div>
  );
};

export default Jobs;

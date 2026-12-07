export const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:3000').replace(/\/$/, '');

export const PIPELINE_STATUS_OPTIONS = [
  { value: 'DISCOVERED', label: 'Discovered' },
  { value: 'SAVED', label: 'Saved' },
  { value: 'PREPARING', label: 'Preparing' },
  { value: 'APPLIED', label: 'Applied' },
  { value: 'ASSESSMENT', label: 'Assessment' },
  { value: 'INTERVIEW', label: 'Interview' },
  { value: 'INTERVIEWING', label: 'Interviewing' },
  { value: 'OFFER', label: 'Offer' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'ANALYZING', label: 'Analyzing' },
  { value: 'MATCHED', label: 'Matched' }
];

export const LIFECYCLE_STAGES = [
  { id: 'SAVED', label: 'Saved', color: '#64748b', tone: 'neutral' },
  { id: 'PREPARING', label: 'Preparing', color: '#f59e0b', tone: 'warn' },
  { id: 'APPLIED', label: 'Applied', color: '#3b82f6', tone: 'info' },
  { id: 'ASSESSMENT', label: 'Assessment', color: '#8b5cf6', tone: 'purple' },
  { id: 'INTERVIEW', label: 'Interview', color: '#06b6d4', tone: 'cyan' },
  { id: 'OFFER', label: 'Offer', color: '#10b981', tone: 'success' },
  { id: 'REJECTED', label: 'Rejected', color: '#ef4444', tone: 'danger' }
];

export function formatStageLabel(stage) {
  const normalized = stage === 'INTERVIEWING' ? 'INTERVIEW' : stage;
  const match = PIPELINE_STATUS_OPTIONS.find((s) => s.value === normalized || s.value === stage);
  return match ? match.label : stage || 'Saved';
}

export const SOURCE_LABELS = {
  MANUAL_PASTE: 'Pasted Text',
  FILE_IMPORT: 'File Import',
  HYBRID_IMPORT: 'Text + Document',
  CHROME_EXTENSION: 'Chrome Extension',
  EMAIL_INGESTION: 'Email Connector',
  JOB_DISCOVERY: 'Job Discovery',
  MANUAL_ENTRY: 'Manual Entry'
};

export function formatSourceLabel(source) {
  return SOURCE_LABELS[source] || source || 'Unknown';
}

export function formatShortDate(dateValue) {
  if (!dateValue) return 'N/A';
  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) return String(dateValue);
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatDateTime(dateValue) {
  if (!dateValue) return '';
  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) return String(dateValue);
  return date.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function getMatchDisplay(item) {
  const summary = item?.matchSummary;
  const procStatus = item?.processingStatus;
  if (procStatus === 'PENDING' || procStatus === 'PROCESSING') {
    return { label: '...', isScoreable: false, tone: 'muted' };
  }
  if (procStatus === 'FAILED') {
    return { label: 'N/A', isScoreable: false, tone: 'danger' };
  }
  if (summary) {
    if (summary.canScore === false || summary.overallScore === null || summary.overallScore === undefined) {
      return { label: 'N/A', isScoreable: false, tone: 'muted' };
    }
    const score = summary.overallScore;
    return {
      label: `${score}%`,
      score,
      isScoreable: true,
      tone: score >= 70 ? 'accent' : 'primary'
    };
  }
  if (typeof item?.matchScore === 'number' && procStatus === 'COMPLETED') {
    return {
      label: `${item.matchScore}%`,
      score: item.matchScore,
      isScoreable: true,
      tone: item.matchScore >= 70 ? 'accent' : 'primary'
    };
  }
  return { label: 'N/A', isScoreable: false, tone: 'muted' };
}


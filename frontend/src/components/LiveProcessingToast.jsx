import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  X
} from 'lucide-react';
import { useSocket } from '../context/SocketContext';

export default function LiveProcessingToast() {
  const navigate = useNavigate();
  const { activeRuns, toasts, dismissToast, dismissRun } = useSocket();

  const activeRunList = Object.values(activeRuns || {});

  if (activeRunList.length === 0 && (!toasts || toasts.length === 0)) {
    return null;
  }

  const visibleRuns = activeRunList.slice(0, 2);
  const remainingCount = activeRunList.length - visibleRuns.length;

  const handleActionClick = (url, toastId) => {
    if (toastId) dismissToast(toastId);
    if (url) navigate(url);
  };

  return (
    <div className="cl-toast-stack" aria-live="polite" aria-atomic="true">
      {visibleRuns.map((run) => {
        const runKey = run.jobId || run.runId;
        return (
          <div key={runKey} className="cl-live-run-toast">
            <div className="cl-live-run-head">
              <span className="cl-live-run-spinner">
                <Loader2 size={15} className="cl-spin" />
              </span>
              <div className="cl-live-run-info">
                <strong className="cl-live-run-title">
                  {run.taskType === 'RESUME_EXTRACTION' && 'Extracting Resume'}
                  {run.taskType === 'JD_EXTRACTION' && 'Analyzing Job Description'}
                  {run.taskType === 'GITHUB_SYNC' && 'Syncing GitHub'}
                  {!['RESUME_EXTRACTION', 'JD_EXTRACTION', 'GITHUB_SYNC'].includes(run.taskType) && (run.taskType || 'Processing')}
                </strong>
                <span className="cl-live-run-message">{run.message || run.stage || 'In progress...'}</span>
              </div>
              <span className="cl-live-run-pct">{run.progress || 0}%</span>
              <button
                type="button"
                onClick={() => dismissRun(runKey)}
                className="cl-live-run-close"
                aria-label="Dismiss task notification"
                title="Dismiss"
              >
                <X size={13} />
              </button>
            </div>

            <div className="cl-live-run-bar">
              <div
                className="cl-live-run-progress"
                style={{ width: `${Math.max(8, Math.min(100, run.progress || 0))}%` }}
              />
            </div>
          </div>
        );
      })}

      {remainingCount > 0 && (
        <div className="cl-live-run-more">
          <span>+{remainingCount} more background task{remainingCount > 1 ? 's' : ''} running</span>
        </div>
      )}

      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`cl-toast-card ${toast.type === 'PROCESSING_FAILED' ? 'error' : 'success'}`}
        >
          <div className="cl-toast-icon">
            {toast.type === 'PROCESSING_FAILED' ? (
              <AlertTriangle size={16} />
            ) : (
              <CheckCircle2 size={16} />
            )}
          </div>

          <div className="cl-toast-body">
            <strong className="cl-toast-title">{toast.title}</strong>
            {toast.message && <p className="cl-toast-text">{toast.message}</p>}
            {toast.actionUrl && (
              <button
                type="button"
                onClick={() => handleActionClick(toast.actionUrl, toast.id)}
                className="cl-toast-action-btn"
              >
                <span>View details</span>
                <ExternalLink size={11} />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => dismissToast(toast.id)}
            className="cl-toast-close"
            aria-label="Dismiss notification"
          >
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}

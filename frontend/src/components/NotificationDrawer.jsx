import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  Check,
  CheckCheck,
  CheckCircle2,
  ExternalLink,
  Layers,
  Trash2,
  X,
  AlertTriangle,
  Briefcase,
  Compass,
  Loader2,
  Clock,
  Inbox
} from 'lucide-react';
import { useSocket } from '../context/SocketContext';

const CATEGORY_TABS = [
  { id: 'ALL', label: 'All', icon: Bell },
  { id: 'UNREAD', label: 'Unread', icon: Inbox },
  { id: 'MATCH', label: 'Matches', icon: Briefcase },
  { id: 'PROCESSING', label: 'Runs', icon: Layers },
  { id: 'READINESS', label: 'Readiness', icon: Compass }
];

const formatTimeAgo = (dateStr) => {
  if (!dateStr) return '';
  const seconds = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000);
  if (seconds < 45) return 'Just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  if (seconds < 604800) return `${Math.floor(seconds / 86400)}d ago`;
  return new Date(dateStr).toLocaleDateString([], { month: 'short', day: 'numeric' });
};

const getCategoryBadge = (category, type) => {
  if (type === 'PROCESSING_FAILED') return { label: 'Failed Run', tone: 'error' };
  if (type === 'PROCESSING_COMPLETE') return { label: 'Processing Complete', tone: 'success' };
  if (category === 'MATCH') return { label: 'Job Match', tone: 'match' };
  if (category === 'READINESS') return { label: 'Readiness Update', tone: 'readiness' };
  if (category === 'EVIDENCE') return { label: 'Evidence Synced', tone: 'evidence' };
  return { label: 'System', tone: 'default' };
};

const getCategoryIcon = (category, type) => {
  if (type === 'PROCESSING_FAILED') return <AlertTriangle size={15} className="cl-notif-ico-err" />;
  if (category === 'MATCH') return <Briefcase size={15} className="cl-notif-ico-match" />;
  if (category === 'READINESS') return <Compass size={15} className="cl-notif-ico-readiness" />;
  if (category === 'EVIDENCE') return <Layers size={15} className="cl-notif-ico-ev" />;
  if (type === 'PROCESSING_COMPLETE') return <CheckCircle2 size={15} className="cl-notif-ico-ok" />;
  return <Bell size={15} className="cl-notif-ico-default" />;
};

export default function NotificationDrawer({ isOpen, onClose }) {
  const navigate = useNavigate();
  const {
    notifications,
    loadingNotifications,
    unreadCount,
    isConnected,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    clearReadNotifications,
    fetchNotifications
  } = useSocket();

  const [mounted, setMounted] = useState(false);
  const [animatingOpen, setAnimatingOpen] = useState(false);
  const [activeTab, setActiveTab] = useState('ALL');

  useEffect(() => {
    let animTimer;
    let unmountTimer;

    if (isOpen) {
      setMounted(true);
      animTimer = setTimeout(() => {
        setAnimatingOpen(true);
      }, 15);
    } else {
      setAnimatingOpen(false);
      unmountTimer = setTimeout(() => {
        setMounted(false);
      }, 260);
    }

    return () => {
      clearTimeout(animTimer);
      clearTimeout(unmountTimer);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (isOpen) {
      fetchNotifications({
        category: activeTab === 'ALL' || activeTab === 'UNREAD' ? undefined : activeTab,
        unreadOnly: activeTab === 'UNREAD'
      });
    }
  }, [isOpen, activeTab, fetchNotifications]);

  const counts = useMemo(() => {
    return {
      ALL: notifications.length,
      UNREAD: unreadCount,
      MATCH: notifications.filter((n) => n.category === 'MATCH').length,
      PROCESSING: notifications.filter((n) => n.category === 'PROCESSING' || n.type?.startsWith('PROCESSING')).length,
      READINESS: notifications.filter((n) => n.category === 'READINESS').length
    };
  }, [notifications, unreadCount]);

  if (!mounted) return null;

  const filtered = notifications.filter((n) => {
    if (activeTab === 'UNREAD') return !n.read;
    if (activeTab === 'PROCESSING') return n.category === 'PROCESSING' || n.type?.startsWith('PROCESSING');
    if (activeTab !== 'ALL') return n.category === activeTab;
    return true;
  });

  const hasReadItems = notifications.some((n) => n.read);

  const handleItemClick = async (notif) => {
    if (!notif.read) {
      await markAsRead(notif._id);
    }
    if (notif.actionUrl) {
      onClose();
      navigate(notif.actionUrl);
    }
  };

  return (
    <div
      className={`cl-notif-drawer-backdrop ${animatingOpen ? 'is-open' : ''}`}
      onClick={onClose}
    >
      <aside
        className={`cl-notif-drawer ${animatingOpen ? 'is-open' : ''}`}
        onClick={(e) => e.stopPropagation()}
        aria-label="Notification Center"
      >
        <header className="cl-notif-header">
          <div className="cl-notif-title-row">
            <div className="cl-notif-heading-group">
              <h2 className="cl-notif-title">Notifications</h2>
              {unreadCount > 0 && (
                <span className="cl-notif-badge">{unreadCount} unread</span>
              )}
              <div
                className="cl-notif-live-badge"
                title={isConnected ? 'Real-time WebSocket connected' : 'WebSocket offline (reconnecting)'}
              >
                <span className={`cl-notif-status-dot ${isConnected ? 'online' : 'offline'}`} />
                <span>{isConnected ? 'Live' : 'Offline'}</span>
              </div>
            </div>

            <div className="cl-notif-header-actions">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllAsRead}
                  className="cl-notif-action-btn"
                  title="Mark all notifications as read"
                >
                  <CheckCheck size={13} />
                  <span>Mark all read</span>
                </button>
              )}

              {hasReadItems && (
                <button
                  type="button"
                  onClick={clearReadNotifications}
                  className="cl-notif-action-btn subtle"
                  title="Clear all read notifications"
                >
                  <Trash2 size={13} />
                  <span>Clear read</span>
                </button>
              )}

              <button
                type="button"
                onClick={onClose}
                className="cl-notif-close-btn"
                aria-label="Close notifications"
                title="Close (Esc)"
              >
                <X size={15} />
              </button>
            </div>
          </div>
        </header>

        <div className="ws-tabs-band cl-notif-tabs-band">
          <div className="ws-tabs-row" role="tablist" aria-label="Notification categories">
            {CATEGORY_TABS.map((tab) => {
              const count = counts[tab.id] || 0;
              const isSelected = activeTab === tab.id;
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  className={`ws-tab cl-notif-ws-tab ${isSelected ? 'active' : ''}`}
                  onClick={() => setActiveTab(tab.id)}
                >
                  <Icon size={14} />
                  <span>{tab.label}</span>
                  <span className={`cl-notif-tab-count-pill ${isSelected ? 'active' : ''}`}>
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="cl-notif-body">
          {loadingNotifications ? (
            <div className="cl-notif-loading">
              <Loader2 size={20} className="cl-spin" />
              <span>Updating activity...</span>
            </div>
          ) : filtered.length === 0 ? (
            <div className="cl-notif-empty">
              <span className="cl-notif-empty-icon">
                <Bell size={22} strokeWidth={1.8} />
              </span>
              <p className="cl-notif-empty-title">
                {activeTab === 'UNREAD' ? 'No unread notifications' : `No ${activeTab.toLowerCase()} notifications`}
              </p>
              <p className="cl-notif-empty-sub">
                {activeTab === 'UNREAD'
                  ? "You're all caught up! New alerts and matches will appear here."
                  : 'Updates and events for this category will appear here as they occur.'}
              </p>
            </div>
          ) : (
            <ul className="cl-notif-list">
              {filtered.map((item) => {
                const badge = getCategoryBadge(item.category, item.type);
                return (
                  <li
                    key={item._id}
                    className={`cl-notif-item ${item.read ? 'read' : 'unread'}`}
                    onClick={() => handleItemClick(item)}
                  >
                    <div className="cl-notif-item-icon-box">
                      {getCategoryIcon(item.category, item.type)}
                    </div>

                    <div className="cl-notif-item-content">
                      <div className="cl-notif-item-meta-row">
                        <span className={`cl-notif-pill ${badge.tone}`}>
                          {badge.label}
                        </span>
                        <span className="cl-notif-item-time">
                          <Clock size={11} style={{ display: 'inline', marginRight: 4, verticalAlign: '-1px' }} />
                          {formatTimeAgo(item.createdAt)}
                        </span>
                      </div>

                      <strong className="cl-notif-item-title">{item.title}</strong>

                      {item.message && (
                        <p className="cl-notif-item-message">{item.message}</p>
                      )}

                      <div className="cl-notif-item-footer">
                        {item.actionUrl ? (
                          <span className="cl-notif-item-action-link">
                            <span>View details</span>
                            <ExternalLink size={11} />
                          </span>
                        ) : <span />}

                        <div className="cl-notif-item-btns" onClick={(e) => e.stopPropagation()}>
                          {!item.read && (
                            <button
                              type="button"
                              onClick={() => markAsRead(item._id)}
                              className="cl-notif-icon-action"
                              title="Mark as read"
                            >
                              <Check size={13} />
                              <span style={{ fontSize: '0.7rem', marginLeft: 3 }}>Mark read</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => deleteNotification(item._id)}
                            className="cl-notif-icon-action danger"
                            title="Delete notification"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <footer className="cl-notif-drawer-footer">
          <span className="cl-notif-footer-summary">
            {filtered.length} {filtered.length === 1 ? 'notification' : 'notifications'} in {activeTab === 'ALL' ? 'total' : activeTab.toLowerCase()}
          </span>
          <span className="cl-notif-footer-tip">Esc to close</span>
        </footer>
      </aside>
    </div>
  );
}

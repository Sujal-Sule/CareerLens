import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { API_BASE } from '../utils/opportunityHelpers';

const SocketContext = createContext(null);

const EMPTY_COUNTS = {
  all: 0,
  unread: 0,
  match: 0,
  processing: 0,
  readiness: 0
};

const matchesNotificationTab = (notification, tab) => {
  if (!notification) return false;
  const normalized = String(tab || 'all').toLowerCase();
  if (normalized === 'all') return true;
  if (normalized === 'unread') return !notification.read;
  if (normalized === 'match') return notification.category === 'MATCH' || notification.type === 'MATCH_FOUND';
  if (normalized === 'processing') return notification.category === 'PROCESSING';
  if (normalized === 'readiness') return notification.category === 'READINESS' || notification.type === 'READINESS_UPDATE';
  return notification.category === normalized.toUpperCase();
};

export const SocketProvider = ({ children }) => {
  const [isConnected, setIsConnected] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notificationCounts, setNotificationCounts] = useState(EMPTY_COUNTS);
  const [notifications, setNotifications] = useState([]);
  const [activeRuns, setActiveRuns] = useState({});
  const [toasts, setToasts] = useState([]);
  const [loadingNotifications, setLoadingNotifications] = useState(false);
  const [socketInstance, setSocketInstance] = useState(null);

  const socketRef = useRef(null);
  const activeTabRef = useRef('all');
  const fetchSeqRef = useRef(0);
  const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;

  const applyCounts = useCallback((nextCounts) => {
    if (!nextCounts || typeof nextCounts !== 'object') return;
    setNotificationCounts({
      all: Number(nextCounts.all) || 0,
      unread: Number(nextCounts.unread) || 0,
      match: Number(nextCounts.match) || 0,
      processing: Number(nextCounts.processing) || 0,
      readiness: Number(nextCounts.readiness) || 0
    });
    if (typeof nextCounts.unread === 'number') {
      setUnreadCount(nextCounts.unread);
    }
  }, []);

  const dismissToast = useCallback((toastId) => {
    setToasts((prev) => prev.filter((t) => t.id !== toastId));
  }, []);

  const dismissRun = useCallback((id) => {
    setActiveRuns((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }, []);

  const addToast = useCallback((toast) => {
    const id = toast.id || `toast_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const newToast = { ...toast, id, createdAt: Date.now() };

    setToasts((prev) => {
      const filtered = prev.filter(
        (t) => t.id !== id && !(t.title === newToast.title && t.message === newToast.message && t.type === newToast.type)
      );
      return [newToast, ...filtered].slice(0, 5);
    });

    if (!toast.persistent) {
      setTimeout(() => {
        dismissToast(id);
      }, toast.duration || 6500);
    }
  }, [dismissToast]);

  const fetchUnreadCount = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`${API_BASE}/api/notifications/unread-count`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        if (data.counts) {
          applyCounts(data.counts);
        } else if (typeof data.unreadCount === 'number') {
          setUnreadCount(data.unreadCount);
          setNotificationCounts((prev) => ({ ...prev, unread: data.unreadCount }));
        }
      }
    } catch {}
  }, [token, applyCounts]);

  const fetchSyncState = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`${API_BASE}/api/notifications/sync-state`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        if (data.counts) {
          applyCounts(data.counts);
        } else if (typeof data.unreadCount === 'number') {
          setUnreadCount(data.unreadCount);
          setNotificationCounts((prev) => ({ ...prev, unread: data.unreadCount }));
        }
        if (activeTabRef.current === 'all' && Array.isArray(data.latestNotifications)) {
          setNotifications(data.latestNotifications);
        }
        if (Array.isArray(data.activeRuns) && data.activeRuns.length > 0) {
          const runMap = {};
          data.activeRuns.forEach((r) => {
            runMap[r.jobId || r._id] = {
              runId: r._id,
              jobId: r.jobId,
              taskType: r.taskType,
              progress: r.progress || 10,
              stage: r.status,
              message: r.errorDetail || 'Processing in background...'
            };
          });
          setActiveRuns(runMap);
        }
      }
    } catch {}
  }, [token, applyCounts]);

  const fetchNotifications = useCallback(async (options = {}) => {
    if (!token) return;
    const seq = ++fetchSeqRef.current;
    const resolvedTab = String(
      options.tab || (options.unreadOnly ? 'unread' : options.category) || 'all'
    ).toLowerCase();
    activeTabRef.current = resolvedTab;
    setLoadingNotifications(true);
    try {
      const params = new URLSearchParams();
      params.set('tab', resolvedTab);
      if (options.category && options.category !== 'ALL') params.set('category', options.category);
      if (options.unreadOnly) params.set('unreadOnly', 'true');
      params.set('limit', String(options.limit || 50));

      const res = await fetch(`${API_BASE}/api/notifications?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        if (seq !== fetchSeqRef.current) return;
        if (data.success && Array.isArray(data.notifications)) {
          setNotifications(data.notifications);
          if (data.counts) {
            applyCounts(data.counts);
          } else if (typeof data.unreadCount === 'number') {
            setUnreadCount(data.unreadCount);
          }
        }
      }
    } catch {} finally {
      if (seq === fetchSeqRef.current) {
        setLoadingNotifications(false);
      }
    }
  }, [token, applyCounts]);

  const markAsRead = useCallback(async (notificationId) => {
    if (!token || !notificationId) return;
    try {
      setNotifications((prev) =>
        activeTabRef.current === 'unread'
          ? prev.filter((n) => n._id !== notificationId)
          : prev.map((n) => (n._id === notificationId ? { ...n, read: true } : n))
      );

      const res = await fetch(`${API_BASE}/api/notifications/${notificationId}/read`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) {
        fetchNotifications({ tab: activeTabRef.current });
        return;
      }
      const data = await res.json();
      if (data.counts) {
        applyCounts(data.counts);
      } else if (typeof data.unreadCount === 'number') {
        setUnreadCount(data.unreadCount);
      }
    } catch {
      fetchNotifications({ tab: activeTabRef.current });
    }
  }, [token, applyCounts, fetchNotifications]);

  const markAllAsRead = useCallback(async () => {
    if (!token) return;
    try {
      setNotifications((prev) =>
        activeTabRef.current === 'unread' ? [] : prev.map((n) => ({ ...n, read: true }))
      );
      setUnreadCount(0);
      setNotificationCounts((prev) => ({ ...prev, unread: 0 }));

      const res = await fetch(`${API_BASE}/api/notifications/read-all`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) {
        fetchNotifications({ tab: activeTabRef.current });
        return;
      }
      const data = await res.json();
      if (data.counts) {
        applyCounts(data.counts);
      }
    } catch {
      fetchNotifications({ tab: activeTabRef.current });
    }
  }, [token, applyCounts, fetchNotifications]);

  const deleteNotification = useCallback(async (notificationId) => {
    if (!token || !notificationId) return;
    try {
      setNotifications((prev) => prev.filter((n) => n._id !== notificationId));
      const res = await fetch(`${API_BASE}/api/notifications/${notificationId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) {
        fetchNotifications({ tab: activeTabRef.current });
        return;
      }
      const data = await res.json();
      if (data.counts) {
        applyCounts(data.counts);
      } else if (typeof data.unreadCount === 'number') {
        setUnreadCount(data.unreadCount);
      }
    } catch {
      fetchNotifications({ tab: activeTabRef.current });
    }
  }, [token, applyCounts, fetchNotifications]);

  const clearReadNotifications = useCallback(async () => {
    if (!token) return false;
    try {
      const res = await fetch(`${API_BASE}/api/notifications/clear-read`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) {
        await fetchNotifications({ tab: activeTabRef.current });
        return false;
      }
      const data = await res.json();
      setNotifications((prev) => prev.filter((n) => !n.read));
      if (data.counts) {
        applyCounts(data.counts);
      } else {
        await fetchNotifications({ tab: activeTabRef.current });
      }
      return true;
    } catch {
      await fetchNotifications({ tab: activeTabRef.current });
      return false;
    }
  }, [token, applyCounts, fetchNotifications]);

  useEffect(() => {
    if (!token) {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      setIsConnected(false);
      return;
    }

    fetchSyncState();

    const socket = io(API_BASE, {
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 25,
      reconnectionDelay: 1500,
      reconnectionDelayMax: 6000
    });

    socketRef.current = socket;
    setSocketInstance(socket);

    socket.on('connect', () => {
      setIsConnected(true);
      fetchSyncState();
    });

    socket.on('disconnect', () => {
      setIsConnected(false);
    });

    socket.on('NOTIFICATION_CREATED', (data) => {
      if (data?.notification) {
        if (matchesNotificationTab(data.notification, activeTabRef.current)) {
          setNotifications((prev) => [data.notification, ...prev.filter((n) => n._id !== data.notification._id)]);
        }
        addToast({
          id: data.notification._id,
          type: data.notification.type || 'INFO',
          category: data.notification.category,
          title: data.notification.title,
          message: data.notification.message,
          actionUrl: data.notification.actionUrl
        });
      }
      if (data?.counts) {
        applyCounts(data.counts);
      } else if (typeof data?.unreadCount === 'number') {
        setUnreadCount(data.unreadCount);
        setNotificationCounts((prev) => ({ ...prev, unread: data.unreadCount }));
      } else {
        setUnreadCount((prev) => prev + 1);
      }
    });

    socket.on('UNREAD_COUNT_CHANGED', (data) => {
      if (data?.counts) {
        applyCounts(data.counts);
      } else if (typeof data?.unreadCount === 'number') {
        setUnreadCount(data.unreadCount);
        setNotificationCounts((prev) => ({ ...prev, unread: data.unreadCount }));
      }
    });

    socket.on('NOTIFICATION_UPDATED', (data) => {
      if (data?.notification?._id) {
        setNotifications((prev) =>
          activeTabRef.current === 'unread' && data.notification.read
            ? prev.filter((n) => n._id !== data.notification._id)
            : prev.map((n) => (n._id === data.notification._id ? data.notification : n))
        );
      }
      if (data?.counts) {
        applyCounts(data.counts);
      } else if (typeof data?.unreadCount === 'number') {
        setUnreadCount(data.unreadCount);
      }
    });

    socket.on('NOTIFICATIONS_READ_ALL', (data) => {
      setNotifications((prev) =>
        activeTabRef.current === 'unread' ? [] : prev.map((n) => ({ ...n, read: true }))
      );
      if (data?.counts) {
        applyCounts(data.counts);
      } else {
        setUnreadCount(0);
        setNotificationCounts((prev) => ({ ...prev, unread: 0 }));
      }
    });

    socket.on('NOTIFICATION_DELETED', (data) => {
      if (data?.notificationId) {
        setNotifications((prev) => prev.filter((n) => n._id !== data.notificationId));
      }
      if (data?.counts) {
        applyCounts(data.counts);
      } else if (typeof data?.unreadCount === 'number') {
        setUnreadCount(data.unreadCount);
      }
    });

    socket.on('NOTIFICATIONS_CLEARED_READ', (data) => {
      setNotifications((prev) => prev.filter((n) => !n.read));
      if (data?.counts) {
        applyCounts(data.counts);
      }
    });

    socket.on('PROCESSING_PROGRESS', (data) => {
      if (!data?.jobId && !data?.runId) return;
      const key = data.jobId || data.runId;
      setActiveRuns((prev) => ({
        ...prev,
        [key]: {
          ...data,
          updatedAt: Date.now()
        }
      }));
    });

    socket.on('PROCESSING_COMPLETED', (data) => {
      const key = data?.jobId || data?.runId;
      if (key) {
        setActiveRuns((prev) => {
          const next = { ...prev };
          delete next[key];
          return next;
        });
      }
      window.dispatchEvent(new CustomEvent('careerlens:processing_completed', { detail: data }));
    });

    socket.on('PROCESSING_FAILED', (data) => {
      const key = data?.jobId || data?.runId;
      if (key) {
        setActiveRuns((prev) => {
          const next = { ...prev };
          delete next[key];
          return next;
        });
      }
      window.dispatchEvent(new CustomEvent('careerlens:processing_failed', { detail: data }));
    });

    socket.on('OPPORTUNITY_UPDATED', (data) => {
      window.dispatchEvent(new CustomEvent('careerlens:opportunity_updated', { detail: data }));
    });

    socket.on('EVIDENCE_UPDATED', (data) => {
      window.dispatchEvent(new CustomEvent('careerlens:evidence_updated', { detail: data }));
    });

    socket.on('READINESS_UPDATED', (data) => {
      window.dispatchEvent(new CustomEvent('careerlens:readiness_updated', { detail: data }));
    });

    socket.on('ASSESSMENT_COMPLETED', (data) => {
      window.dispatchEvent(new CustomEvent('careerlens:assessment_completed', { detail: data }));
    });

    socket.on('INTERVIEW_COMPLETED', (data) => {
      window.dispatchEvent(new CustomEvent('careerlens:interview_completed', { detail: data }));
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
      setSocketInstance(null);
      setIsConnected(false);
    };
  }, [token, addToast, fetchSyncState, applyCounts]);

  return (
    <SocketContext.Provider
      value={{
        socket: socketInstance,
        isConnected,
        unreadCount,
        notificationCounts,
        notifications,
        loadingNotifications,
        activeRuns,
        toasts,
        dismissToast,
        dismissRun,
        addToast,
        fetchNotifications,
        fetchUnreadCount,
        markAsRead,
        markAllAsRead,
        deleteNotification,
        clearReadNotifications
      }}
    >
      {children}
    </SocketContext.Provider>
  );
};

export const useSocket = () => {
  const context = useContext(SocketContext);
  if (!context) {
    throw new Error('useSocket must be used within a SocketProvider');
  }
  return context;
};

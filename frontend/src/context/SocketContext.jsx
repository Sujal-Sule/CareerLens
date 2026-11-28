import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { API_BASE } from '../utils/opportunityHelpers';

const SocketContext = createContext(null);

export const SocketProvider = ({ children }) => {
  const [isConnected, setIsConnected] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifications, setNotifications] = useState([]);
  const [activeRuns, setActiveRuns] = useState({});
  const [toasts, setToasts] = useState([]);
  const [loadingNotifications, setLoadingNotifications] = useState(false);
  const [socketInstance, setSocketInstance] = useState(null);

  const socketRef = useRef(null);
  const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;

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
        if (typeof data.unreadCount === 'number') {
          setUnreadCount(data.unreadCount);
        }
      }
    } catch {}
  }, [token]);

  const fetchSyncState = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`${API_BASE}/api/notifications/sync-state`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        if (typeof data.unreadCount === 'number') {
          setUnreadCount(data.unreadCount);
        }
        if (Array.isArray(data.latestNotifications)) {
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
  }, [token]);

  const fetchNotifications = useCallback(async (options = {}) => {
    if (!token) return;
    setLoadingNotifications(true);
    try {
      const params = new URLSearchParams();
      if (options.category && options.category !== 'ALL') params.set('category', options.category);
      if (options.unreadOnly) params.set('unreadOnly', 'true');
      params.set('limit', String(options.limit || 30));

      const res = await fetch(`${API_BASE}/api/notifications?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.notifications)) {
          setNotifications(data.notifications);
          if (typeof data.unreadCount === 'number') {
            setUnreadCount(data.unreadCount);
          }
        }
      }
    } catch {} finally {
      setLoadingNotifications(false);
    }
  }, [token]);

  const markAsRead = useCallback(async (notificationId) => {
    if (!token || !notificationId) return;
    try {
      setNotifications((prev) =>
        prev.map((n) => (n._id === notificationId ? { ...n, read: true } : n))
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));

      const res = await fetch(`${API_BASE}/api/notifications/${notificationId}/read`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        if (typeof data.unreadCount === 'number') {
          setUnreadCount(data.unreadCount);
        }
      }
    } catch {}
  }, [token]);

  const markAllAsRead = useCallback(async () => {
    if (!token) return;
    try {
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      setUnreadCount(0);

      await fetch(`${API_BASE}/api/notifications/read-all`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` }
      });
    } catch {}
  }, [token]);

  const deleteNotification = useCallback(async (notificationId) => {
    if (!token || !notificationId) return;
    try {
      setNotifications((prev) => prev.filter((n) => n._id !== notificationId));
      const res = await fetch(`${API_BASE}/api/notifications/${notificationId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        if (typeof data.unreadCount === 'number') {
          setUnreadCount(data.unreadCount);
        }
      }
    } catch {}
  }, [token]);

  const clearReadNotifications = useCallback(async () => {
    if (!token) return;
    try {
      setNotifications((prev) => prev.filter((n) => !n.read));
      await fetch(`${API_BASE}/api/notifications/clear-read`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
    } catch {}
  }, [token]);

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
        setNotifications((prev) => [data.notification, ...prev.filter((n) => n._id !== data.notification._id)]);
        addToast({
          id: data.notification._id,
          type: data.notification.type || 'INFO',
          category: data.notification.category,
          title: data.notification.title,
          message: data.notification.message,
          actionUrl: data.notification.actionUrl
        });
      }
      if (typeof data?.unreadCount === 'number') {
        setUnreadCount(data.unreadCount);
      } else {
        setUnreadCount((prev) => prev + 1);
      }
    });

    socket.on('UNREAD_COUNT_CHANGED', (data) => {
      if (typeof data?.unreadCount === 'number') {
        setUnreadCount(data.unreadCount);
      }
    });

    socket.on('NOTIFICATION_UPDATED', (data) => {
      if (data?.notification?._id) {
        setNotifications((prev) =>
          prev.map((n) => (n._id === data.notification._id ? data.notification : n))
        );
      }
      if (typeof data?.unreadCount === 'number') {
        setUnreadCount(data.unreadCount);
      }
    });

    socket.on('NOTIFICATIONS_READ_ALL', () => {
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      setUnreadCount(0);
    });

    socket.on('NOTIFICATION_DELETED', (data) => {
      if (data?.notificationId) {
        setNotifications((prev) => prev.filter((n) => n._id !== data.notificationId));
      }
      if (typeof data?.unreadCount === 'number') {
        setUnreadCount(data.unreadCount);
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
  }, [token, addToast, fetchSyncState]);

  return (
    <SocketContext.Provider
      value={{
        socket: socketInstance,
        isConnected,
        unreadCount,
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

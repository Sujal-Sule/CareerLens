import { useCallback, useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { BarChart3, Bell, Briefcase, ChevronsLeft, ClipboardCheck, Compass, Home, Layers, LogOut, MessageSquare, Puzzle, User, UserCircle2 } from 'lucide-react';
import { clearWorkspaceCache, getWorkspaceCache, setWorkspaceCache } from '../utils/workspaceCache';
import { API_BASE } from '../utils/opportunityHelpers';
import { getAccountInitials } from '../utils/accountHelpers';
import SkiperThemeToggle from './SkiperThemeToggle';
import AccountProfileModal from './AccountProfileModal';
import NotificationDrawer from './NotificationDrawer';
import LiveProcessingToast from './LiveProcessingToast';
import { useSocket } from '../context/SocketContext';

const SIDEBAR_STORAGE_KEY = 'careerlens_sidebar_expanded';

const getStoredSidebarExpanded = () => {
  try {
    return localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
};

const getStoredUser = () => {
  try {
    const raw = localStorage.getItem('user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

const getStoredScheme = () => {
  try {
    const val = localStorage.getItem('color-scheme');
    return val === 'light' || val === 'dark' ? val : null;
  } catch {
    return null;
  }
};

const applyDocumentScheme = (storedScheme, isDark) => {
  if (typeof document === 'undefined') return;
  const metaScheme = document.querySelector('meta[name="color-scheme"]');
  if (metaScheme) {
    metaScheme.setAttribute('content', storedScheme ?? 'light dark');
  }
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', isDark ? '#09090B' : '#CCD6F0');
  }
};

export default function Layout() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const isFullWidthWorkspace =
    pathname.startsWith('/dashboard') ||
    pathname.startsWith('/jobs') ||
    pathname.startsWith('/readiness') ||
    pathname.startsWith('/assessments') ||
    pathname.startsWith('/interviews') ||
    pathname.startsWith('/intelligence') ||
    pathname.startsWith('/profile');

  const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
  const cachedAccount = getWorkspaceCache('account_me', token)?.data || null;

  const [sidebarExpanded, setSidebarExpanded] = useState(getStoredSidebarExpanded);
  const [accountUser, setAccountUser] = useState(() => cachedAccount || getStoredUser());
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [notificationDrawerOpen, setNotificationDrawerOpen] = useState(false);
  const [avatarLoadError, setAvatarLoadError] = useState(false);
  const [storedScheme, setStoredScheme] = useState(getStoredScheme);
  const [systemDark, setSystemDark] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches
  );

  const { unreadCount, isConnected } = useSocket();

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onMediaChange = (e) => setSystemDark(e.matches);
    const onStorage = (e) => {
      if (e.key === 'color-scheme') {
        setStoredScheme(e.newValue === 'light' || e.newValue === 'dark' ? e.newValue : null);
      }
    };
    media.addEventListener('change', onMediaChange);
    window.addEventListener('storage', onStorage);
    return () => {
      media.removeEventListener('change', onMediaChange);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const effectiveScheme = storedScheme ?? (systemDark ? 'dark' : 'light');
  const isDark = effectiveScheme === 'dark';

  const syncAccountFromServer = useCallback(async (signal) => {
    if (!token) return null;
    try {
      const res = await fetch(`${API_BASE}/api/auth/me`, {
        headers: { Authorization: `Bearer ${token}` },
        signal
      });
      if (!res.ok) return null;
      const data = await res.json();
      if (!data?.user) return null;
      setAccountUser(data.user);
      setWorkspaceCache('account_me', data.user, token);
      try {
        localStorage.setItem('user', JSON.stringify(data.user));
      } catch {
      }
      return data.user;
    } catch {
      return null;
    }
  }, [token]);

  useEffect(() => {
    if (!token) return undefined;
    const controller = new AbortController();
    syncAccountFromServer(controller.signal);
    return () => controller.abort();
  }, [token, syncAccountFromServer]);

  const handleOpenAccountModal = () => {
    setAccountModalOpen(true);
    syncAccountFromServer();
  };

  useEffect(() => {
    applyDocumentScheme(storedScheme, isDark);
  }, [storedScheme, isDark]);

  const handleSelectThemeMode = (nextMode) => {
    const nextStored = nextMode === 'light' || nextMode === 'dark' ? nextMode : null;
    const nextDark = nextStored ? nextStored === 'dark' : systemDark;
    try {
      if (nextStored === null) {
        localStorage.removeItem('color-scheme');
      } else {
        localStorage.setItem('color-scheme', nextStored);
      }
    } catch {
    }
    applyDocumentScheme(nextStored, nextDark);
    setStoredScheme(nextStored);
  };

  const handleToggleSidebar = () => {
    setSidebarExpanded((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      } catch {
      }
      return next;
    });
  };

  return (
    <div className="app-container">
      <a href="#main-content" className="skip-link visually-hidden">
        Skip to main content
      </a>

      <aside className={`slim-sidebar ${sidebarExpanded ? 'expanded' : ''}`} aria-label="Workspace sidebar">
        <div className="sidebar-top-stack">
          <button
            type="button"
            onClick={handleToggleSidebar}
            className="sidebar-brand-mark"
            aria-expanded={sidebarExpanded}
            aria-label={sidebarExpanded ? 'Collapse navigation sidebar' : 'Expand navigation sidebar'}
            title={sidebarExpanded ? 'Collapse sidebar' : 'Expand sidebar'}
          >
            <span className="sidebar-brand-tile" aria-hidden="true">
              <Layers size={18} strokeWidth={2.2} />
            </span>
            <span className="sidebar-brand-label">CareerLens</span>
            <ChevronsLeft size={14} strokeWidth={2} className="sidebar-brand-chevron" aria-hidden="true" />
          </button>

          <nav aria-label="Primary" className="sidebar-nav-group">
            <NavLink
              to="/dashboard"
              className={({ isActive }) => `sidebar-icon ${isActive ? 'active' : ''}`}
              aria-label="Dashboard"
              title={sidebarExpanded ? undefined : 'Dashboard'}
            >
              <Home size={18} strokeWidth={1.9} className="sidebar-nav-svg" aria-hidden="true" />
              <span className="sidebar-label">Dashboard</span>
            </NavLink>
            <NavLink
              to="/jobs"
              className={({ isActive }) => `sidebar-icon ${isActive ? 'active' : ''}`}
              aria-label="Job Inbox"
              title={sidebarExpanded ? undefined : 'Job Inbox'}
            >
              <Briefcase size={18} strokeWidth={1.9} className="sidebar-nav-svg" aria-hidden="true" />
              <span className="sidebar-label">Job Inbox</span>
            </NavLink>
            <NavLink
              to="/readiness"
              className={({ isActive }) => `sidebar-icon ${isActive ? 'active' : ''}`}
              aria-label="Career Readiness"
              title={sidebarExpanded ? undefined : 'Readiness'}
            >
              <Compass size={18} strokeWidth={1.9} className="sidebar-nav-svg" aria-hidden="true" />
              <span className="sidebar-label">Readiness</span>
            </NavLink>
            <NavLink
              to="/assessments"
              className={({ isActive }) => `sidebar-icon ${isActive ? 'active' : ''}`}
              aria-label="Adaptive Assessments"
              title={sidebarExpanded ? undefined : 'Assessments'}
            >
              <ClipboardCheck size={18} strokeWidth={1.9} className="sidebar-nav-svg" aria-hidden="true" />
              <span className="sidebar-label">Assessments</span>
            </NavLink>
            <NavLink
              to="/interviews"
              className={({ isActive }) => `sidebar-icon ${isActive ? 'active' : ''}`}
              aria-label="AI Interview Practice"
              title={sidebarExpanded ? undefined : 'AI Interview'}
            >
              <MessageSquare size={18} strokeWidth={1.9} className="sidebar-nav-svg" aria-hidden="true" />
              <span className="sidebar-label">AI Interview</span>
            </NavLink>
            <NavLink
              to="/intelligence"
              className={({ isActive }) => `sidebar-icon ${isActive ? 'active' : ''}`}
              aria-label="Job Discovery & Analytics"
              title={sidebarExpanded ? undefined : 'Discovery & Analytics'}
            >
              <BarChart3 size={18} strokeWidth={1.9} className="sidebar-nav-svg" aria-hidden="true" />
              <span className="sidebar-label">Discovery</span>
            </NavLink>
            <NavLink
              to="/profile"
              className={({ isActive }) => `sidebar-icon ${isActive ? 'active' : ''}`}
              aria-label="Profile & Skill Graph"
              title={sidebarExpanded ? undefined : 'Profile & Skill Graph'}
            >
              <User size={18} strokeWidth={1.9} className="sidebar-nav-svg" aria-hidden="true" />
              <span className="sidebar-label">Profile</span>
            </NavLink>

            <button
              type="button"
              onClick={() => setNotificationDrawerOpen(true)}
              className={`sidebar-icon sidebar-notif-btn ${unreadCount > 0 ? 'has-unread' : ''}`}
              aria-label="Notifications"
              title={sidebarExpanded ? undefined : `Notifications${unreadCount > 0 ? ` (${unreadCount})` : ''}`}
            >
              <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                <Bell size={18} strokeWidth={1.9} className="sidebar-nav-svg" aria-hidden="true" />
                {unreadCount > 0 && (
                  <span className="sidebar-notif-dot" aria-hidden="true">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </div>
              <span className="sidebar-label">Notifications</span>
              {sidebarExpanded && unreadCount > 0 && (
                <span className="sidebar-notif-badge-pill" aria-hidden="true">
                  {unreadCount}
                </span>
              )}
            </button>
          </nav>
        </div>

        <div className="sidebar-utility-group">
          <NavLink
            to="/extension"
            className={({ isActive }) => `sidebar-icon ${isActive ? 'active' : ''}`}
            aria-label="Browser Extension"
            title={sidebarExpanded ? undefined : 'Browser Extension'}
          >
            <Puzzle size={17} strokeWidth={1.9} className="sidebar-nav-svg" aria-hidden="true" />
            <span className="sidebar-label">Browser Extension</span>
          </NavLink>

          <button
            type="button"
            onClick={handleOpenAccountModal}
            className="sidebar-icon sidebar-account-btn"
            aria-label="Account Profile"
            title={sidebarExpanded ? undefined : accountUser?.name || 'Account Profile'}
          >
            <span className="sidebar-avatar-badge" aria-hidden="true">
              {accountUser?.avatarUrl && !avatarLoadError ? (
                <img
                  src={accountUser.avatarUrl}
                  alt={accountUser.name || 'Account'}
                  onError={() => setAvatarLoadError(true)}
                />
              ) : getAccountInitials(accountUser?.name, accountUser?.email) ? (
                <span>{getAccountInitials(accountUser?.name, accountUser?.email)}</span>
              ) : (
                <UserCircle2 size={17} strokeWidth={1.9} />
              )}
            </span>
            <span className="sidebar-label">{accountUser?.name || 'Account'}</span>
          </button>

          <SkiperThemeToggle
            mode={storedScheme ?? 'system'}
            isDark={isDark}
            systemDark={systemDark}
            expanded={sidebarExpanded}
            onSelectMode={handleSelectThemeMode}
          />

          <button
            type="button"
            onClick={() => {
              clearWorkspaceCache();
              localStorage.removeItem('token');
              localStorage.removeItem('user');
              navigate('/login');
            }}
            className="sidebar-icon sidebar-signout"
            aria-label="Sign out"
            title={sidebarExpanded ? undefined : 'Sign out'}
          >
            <LogOut size={17} strokeWidth={1.9} className="sidebar-nav-svg" aria-hidden="true" />
            <span className="sidebar-label">Sign Out</span>
          </button>
        </div>
      </aside>

      <main
        id="main-content"
        tabIndex={-1}
        className={`app-main ${isFullWidthWorkspace ? 'app-main-full' : ''}`}
      >
        <Outlet />
      </main>

      <AccountProfileModal
        isOpen={accountModalOpen}
        user={accountUser}
        onSaved={(updatedUser) => {
          setAvatarLoadError(false);
          setAccountUser(updatedUser);
          setWorkspaceCache('account_me', updatedUser, token);
          try {
            localStorage.setItem('user', JSON.stringify(updatedUser));
          } catch {
          }
        }}
        onDeleted={() => {
          setAccountModalOpen(false);
          clearWorkspaceCache();
          localStorage.removeItem('token');
          localStorage.removeItem('user');
          navigate('/login', { replace: true });
        }}
        onClose={() => setAccountModalOpen(false)}
      />

      <NotificationDrawer
        isOpen={notificationDrawerOpen}
        onClose={() => setNotificationDrawerOpen(false)}
      />

      <LiveProcessingToast />
    </div>
  );
}

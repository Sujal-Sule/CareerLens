import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Check, Monitor, Moon, Sun } from 'lucide-react';

const STYLE_ID = 'theme-transition-styles';

function createCircleBottomLeftCss() {
  return `
    ::view-transition-group(root) {
      animation-duration: 1s;
      animation-timing-function: var(--expo-out);
    }

    ::view-transition-new(root) {
      animation-name: reveal-light-bottom-left;
    }

    ::view-transition-old(root),
    .dark::view-transition-old(root) {
      animation: none;
      z-index: -1;
    }

    .dark::view-transition-new(root) {
      animation-name: reveal-dark-bottom-left;
    }

    @keyframes reveal-dark-bottom-left {
      from {
        clip-path: circle(0% at 0% 100%);
      }
      to {
        clip-path: circle(150.0% at 0% 100%);
      }
    }

    @keyframes reveal-light-bottom-left {
      from {
        clip-path: circle(0% at 0% 100%);
      }
      to {
        clip-path: circle(150.0% at 0% 100%);
      }
    }
  `;
}

const THEME_OPTIONS = [
  { id: 'light', label: 'Light', icon: Sun },
  { id: 'dark', label: 'Dark', icon: Moon },
  { id: 'system', label: 'Device', icon: Monitor }
];

export default function SkiperThemeToggle({
  mode,
  isDark,
  systemDark,
  expanded = false,
  onSelectMode
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const handleOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const selectTheme = useCallback(
    (nextMode) => {
      const nextIsDark = nextMode === 'system' ? systemDark : nextMode === 'dark';
      const effectiveChanged = nextIsDark !== isDark;

      flushSync(() => {
        setOpen(false);
      });

      if (typeof window === 'undefined') {
        onSelectMode(nextMode);
        return;
      }

      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (!effectiveChanged || !document.startViewTransition || reducedMotion) {
        onSelectMode(nextMode);
        return;
      }

      let styleElement = document.getElementById(STYLE_ID);
      if (!styleElement) {
        styleElement = document.createElement('style');
        styleElement.id = STYLE_ID;
        document.head.appendChild(styleElement);
      }
      styleElement.textContent = createCircleBottomLeftCss();

      document.startViewTransition(() => {
        flushSync(() => {
          onSelectMode(nextMode);
        });
      });
    },
    [isDark, onSelectMode, systemDark]
  );

  const ActiveIcon = mode === 'light' ? Sun : mode === 'dark' ? Moon : Monitor;
  const modeLabel = mode === 'light' ? 'Light' : mode === 'dark' ? 'Dark' : 'Device';

  return (
    <div ref={containerRef} className="theme-switcher-wrap">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className={`sidebar-icon ${open ? 'theme-open' : ''}`}
        aria-label={`Theme: ${modeLabel}. Choose light, dark, or device`}
        aria-expanded={open}
        aria-haspopup="menu"
        title={expanded ? undefined : `Theme: ${modeLabel}`}
      >
        <ActiveIcon size={17} strokeWidth={1.9} className="sidebar-nav-svg" aria-hidden="true" />
        <span className="sidebar-label">Theme: {modeLabel}</span>
      </button>

      {open && (
        <div className="theme-menu-popover" role="menu" aria-label="Theme appearance">
          {THEME_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const selected = mode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="menuitemradio"
                aria-checked={selected}
                onClick={() => selectTheme(opt.id)}
                className={`theme-menu-item ${selected ? 'active' : ''}`}
              >
                <Icon size={14} strokeWidth={2} aria-hidden="true" />
                <span>{opt.label}</span>
                {selected && <Check size={13} strokeWidth={2.3} className="theme-menu-check" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

import { useEffect, useRef } from "react";
import { LayoutDashboard, LogIn } from "lucide-react";
import Roll from "./Roll";

export interface MenuItem {
  id: string;
  label: string;
}

/**
 * Full-screen chapter index. It is kept mounted so the lines can animate out,
 * and `visibility: hidden` in the closed state keeps it out of the tab order.
 */
export default function NavOverlay({
  open,
  items,
  active,
  onClose,
  isLoggedIn = false,
}: {
  open: boolean;
  items: MenuItem[];
  active: string;
  onClose: () => void;
  isLoggedIn?: boolean;
}) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    panel?.querySelector<HTMLAnchorElement>("a")?.focus();
    const trap = (event: KeyboardEvent) => {
      if (event.key !== "Tab" || !panel) return;
      const focusable = panel.querySelectorAll<HTMLElement>("a[href]");
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", trap);
    return () => window.removeEventListener("keydown", trap);
  }, [open]);

  const appBase =
    (import.meta as any).env?.VITE_APP_URL ||
    (typeof window !== "undefined" && window.location.port === "5173"
      ? "http://localhost:5174"
      : "");
  const authUrl = isLoggedIn ? `${appBase}/dashboard` : `${appBase}/login`;

  return (
    <div
      id="chapter-index"
      ref={panelRef}
      className={`nav-overlay ${open ? "is-open" : ""}`}
      aria-hidden={!open}
    >
      <div className="nav-overlay-grid container">
        <div className="nav-overlay-meta">
          <p>
            {isLoggedIn
              ? "Your session is active. Open your dashboard to view matches and verify your evidence."
              : "Sign in to assemble your evidence profile from repositories, resumes, and project artifacts."}
          </p>
          <a
            className="nav-overlay-cta"
            href={authUrl}
            onClick={onClose}
          >
            <Roll>{isLoggedIn ? "Open Dashboard" : "Log In / Register"}</Roll>
            {isLoggedIn ? <LayoutDashboard size={16} /> : <LogIn size={16} />}
          </a>
        </div>

        <nav className="nav-overlay-list" aria-label="Chapters">
          {items.map((item, index) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              onClick={onClose}
              style={{ "--i": index } as React.CSSProperties}
              aria-current={active === item.id ? "location" : undefined}
            >
              <span className="nav-overlay-index">
                {String(index + 1).padStart(2, "0")}
              </span>
              <span className="nav-overlay-label">
                <Roll>{item.label}</Roll>
              </span>
            </a>
          ))}
        </nav>
      </div>
    </div>
  );
}

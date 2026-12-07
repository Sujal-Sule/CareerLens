import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Puzzle
} from 'lucide-react';
import '@fontsource-variable/manrope';
import '@fontsource/instrument-serif/400.css';
import '@fontsource/instrument-serif/400-italic.css';
import '../landing/landing.css';
import './privacy.css';
import './extension.css';

const EXTENSION_ZIP_URL =
  'https://github.com/Sujal-Sule/CareerLens/releases/latest/download/careerlens-extension.zip';
const RELEASE_NOTES_URL =
  'https://github.com/Sujal-Sule/CareerLens/releases/latest';

const EXTENSION_URLS = [
  { id: 'chrome', label: 'Google Chrome', url: 'chrome://extensions' },
  { id: 'brave', label: 'Brave Browser', url: 'brave://extensions' },
  { id: 'edge', label: 'Microsoft Edge', url: 'edge://extensions' }
];

const SUPPORTED_PLATFORMS = [
  'LinkedIn',
  'Indeed',
  'Greenhouse',
  'Lever',
  'Workday',
  'Wellfound',
  'Internshala',
  'Unstop',
  'Naukri',
  'Glassdoor',
  'SmartRecruiters',
  'Ashby',
  'ZipRecruiter',
  'YC Work at a Startup',
  'Gmail (Webmail)',
  'Outlook (Webmail)'
];

export default function ExtensionDownload() {
  const [downloadStarted, setDownloadStarted] = useState(false);
  const [copiedId, setCopiedId] = useState('');
  const guideRef = useRef(null);
  const copyTimerRef = useRef(null);

  useEffect(() => {
    const prevTitle = document.title;
    document.title = 'Browser Extension Setup | CareerLens';
    return () => {
      document.title = prevTitle;
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const handleDownload = () => {
    const anchor = document.createElement('a');
    anchor.href = EXTENSION_ZIP_URL;
    anchor.download = 'careerlens-extension.zip';
    anchor.rel = 'noopener';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();

    setDownloadStarted(true);
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    guideRef.current?.scrollIntoView({
      behavior: reducedMotion ? 'auto' : 'smooth',
      block: 'start'
    });
  };

  const handleCopyUrl = async (id, value) => {
    let copied = false;
    try {
      await navigator.clipboard.writeText(value);
      copied = true;
    } catch {
      const helper = document.createElement('textarea');
      helper.value = value;
      helper.setAttribute('readonly', '');
      helper.style.position = 'fixed';
      helper.style.opacity = '0';
      document.body.appendChild(helper);
      helper.select();
      copied = document.execCommand('copy');
      helper.remove();
    }

    if (copied) {
      setCopiedId(id);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedId(''), 2200);
    }
  };

  return (
    <div className="landing-root privacy-shell">
      <header className="privacy-header">
        <nav className="privacy-nav" aria-label="Primary">
          <Link to="/" className="privacy-brand">
            <span className="status-dot" aria-hidden="true" />
            <span>CareerLens</span>
          </Link>
          <Link to="/" className="privacy-back-link">
            <ArrowLeft size={16} aria-hidden="true" />
            <span>Back to Home</span>
          </Link>
        </nav>
      </header>

      <main className="privacy-main">
        <div className="privacy-hero">
          <div className="privacy-meta-row">
            <Puzzle size={15} aria-hidden="true" />
            <span>CareerLens — Job Capture &amp; Match</span>
          </div>
          <h1 className="privacy-title">
            Browser <span className="serif">Extension</span>
          </h1>
          <p className="privacy-lead">
            Detect job descriptions across career boards and webmail in one click, match
            requirements against your verified skill graph, and save postings straight to your
            CareerLens Job Inbox.
          </p>

          <div className="ext-specs-row">
            <span className="ext-spec-pill">Version v1.2.0</span>
            <span className="ext-spec-pill">Manifest V3</span>
            <span className="ext-spec-pill">Chrome · Brave · Edge · Arc</span>
          </div>

          <div className="ext-hero-actions">
            <button type="button" onClick={handleDownload} className="ext-download-btn">
              <Download size={18} aria-hidden="true" />
              <span>Download Extension (.zip)</span>
            </button>
            <a
              href={RELEASE_NOTES_URL}
              target="_blank"
              rel="noreferrer"
              className="ext-secondary-link"
            >
              <span>View Release Notes on GitHub</span>
              <ExternalLink size={15} aria-hidden="true" />
            </a>
          </div>

          {downloadStarted && (
            <div className="ext-confirm-banner" role="status" aria-live="polite">
              <CheckCircle2 size={20} aria-hidden="true" style={{ flexShrink: 0, marginTop: '2px' }} />
              <span>Download started — follow the 4 steps below to install</span>
            </div>
          )}
        </div>

        <div
          id="install-guide"
          ref={guideRef}
          className={`privacy-paper ext-guide-paper ${downloadStarted ? 'is-highlighted' : ''}`}
        >
          <article className="privacy-article">
            <section className="privacy-section" aria-labelledby="install-heading">
              <h2 id="install-heading">4-Step Installation Guide</h2>
              <p>
                Install the unpacked CareerLens extension package in under two minutes on Chrome,
                Brave, Edge, or Arc.
              </p>

              <ol className="ext-steps-grid">
                <li className="ext-step-card">
                  <div className="ext-step-head">
                    <span className="ext-step-num" aria-hidden="true">1</span>
                    <h3 className="ext-step-title">Unzip to a permanent folder</h3>
                  </div>
                  <p>
                    Extract <span className="privacy-inline-code">careerlens-extension.zip</span>{' '}
                    into a permanent folder you will not delete or move (for example, inside
                    Documents or Applications). Browsers load unpacked extensions directly from this
                    folder.
                  </p>
                </li>

                <li className="ext-step-card">
                  <div className="ext-step-head">
                    <span className="ext-step-num" aria-hidden="true">2</span>
                    <h3 className="ext-step-title">Open your browser&apos;s Extensions page</h3>
                  </div>
                  <p>
                    Browsers block clickable internal links from websites. Copy your browser&apos;s
                    extensions URL below, open a new browser tab, paste it into the address bar, and
                    press Enter.
                  </p>
                  <div className="ext-copy-grid">
                    {EXTENSION_URLS.map((item) => {
                      const isCopied = copiedId === item.id;
                      return (
                        <div key={item.id} className="ext-copy-row">
                          <div className="ext-copy-meta">
                            <span className="ext-copy-browser">{item.label}</span>
                            <code className="ext-copy-url">{item.url}</code>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleCopyUrl(item.id, item.url)}
                            className={`ext-copy-btn ${isCopied ? 'is-copied' : ''}`}
                            aria-label={`Copy ${item.url} for ${item.label}`}
                          >
                            {isCopied ? (
                              <>
                                <Check size={14} aria-hidden="true" />
                                <span>Copied!</span>
                              </>
                            ) : (
                              <>
                                <Copy size={14} aria-hidden="true" />
                                <span>Copy</span>
                              </>
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </li>

                <li className="ext-step-card">
                  <div className="ext-step-head">
                    <span className="ext-step-num" aria-hidden="true">3</span>
                    <h3 className="ext-step-title">Enable Developer Mode &amp; Load Unpacked</h3>
                  </div>
                  <p>
                    Toggle <strong>Developer mode</strong> ON in the top-right corner of the
                    Extensions page, click <strong>Load unpacked</strong>, and select the extracted
                    folder that contains <span className="privacy-inline-code">manifest.json</span>.
                  </p>
                </li>

                <li className="ext-step-card">
                  <div className="ext-step-head">
                    <span className="ext-step-num" aria-hidden="true">4</span>
                    <h3 className="ext-step-title">Pin &amp; Connect</h3>
                  </div>
                  <p>
                    Pin the CareerLens icon from the toolbar puzzle menu, open{' '}
                    <a
                      href="https://careerlens.teamcodezilla.in/dashboard"
                      target="_blank"
                      rel="noreferrer"
                      style={{ textDecoration: 'underline', textUnderlineOffset: '0.2em' }}
                    >
                      https://careerlens.teamcodezilla.in/dashboard
                    </a>{' '}
                    while signed in, click the CareerLens extension icon, and press{' '}
                    <strong>&ldquo;Connect from Open CareerLens Tab&rdquo;</strong>.
                  </p>
                </li>
              </ol>

              <details className="ext-details">
                <summary>Troubleshooting connection or localhost errors</summary>
                <div className="ext-details-body">
                  <p>
                    Seeing a localhost error or connection issue? Reload the extension after logging
                    in on the dashboard, or expand <strong>Server Endpoints</strong> in the popup to
                    verify the production URLs (API:{' '}
                    <span className="privacy-inline-code">
                      https://careerlens-api.malaysiawest.cloudapp.azure.com
                    </span>
                    , Web:{' '}
                    <span className="privacy-inline-code">
                      https://careerlens.teamcodezilla.in
                    </span>
                    ) or click <strong>Reset to Production</strong>.
                  </p>
                </div>
              </details>
            </section>

            <section className="privacy-section" aria-labelledby="supported-platforms">
              <h2 id="supported-platforms">Supported Job Boards &amp; Webmail Capture</h2>
              <p>
                Automatic role, employer, location, and job description extraction works on 14
                supported job portals plus webmail recruitment messages (with manual selection and
                page extraction fallback on any site):
              </p>
              <ul className="ext-platforms-grid">
                {SUPPORTED_PLATFORMS.map((platform) => (
                  <li key={platform} className="ext-platform-chip">
                    {platform}
                  </li>
                ))}
              </ul>
            </section>
          </article>
        </div>
      </main>

      <footer className="privacy-footer">
        <div className="privacy-footer-inner">
          <span>© 2026 CareerLens</span>
          <div className="ext-footer-links">
            <Link to="/privacy" className="privacy-footer-link">
              Privacy Policy
            </Link>
            <Link to="/" className="privacy-footer-link">
              Back to Home
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

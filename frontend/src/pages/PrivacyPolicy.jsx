import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import '@fontsource-variable/manrope';
import '@fontsource/instrument-serif/400.css';
import '@fontsource/instrument-serif/400-italic.css';
import '../landing/landing.css';
import './privacy.css';

export default function PrivacyPolicy() {
  useEffect(() => {
    const prevTitle = document.title;
    document.title = 'Privacy Policy | CareerLens';
    return () => {
      document.title = prevTitle;
    };
  }, []);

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
            <ShieldCheck size={15} aria-hidden="true" />
            <span>Effective Date: December 2026</span>
          </div>
          <h1 className="privacy-title">
            Privacy <span className="serif">Policy</span>
          </h1>
          <p className="privacy-lead">
            How CareerLens collects, processes, protects, and deletes information across our web
            workspace and browser extension.
          </p>
        </div>

        <div className="privacy-paper">
          <article className="privacy-article">
            <section className="privacy-section" aria-labelledby="policy-overview">
              <h2 id="policy-overview">1. Overview</h2>
              <p>
                This Privacy Policy applies to the CareerLens web platform (
                <span className="privacy-inline-code">https://careerlens.teamcodezilla.in</span>) and
                the <strong>&ldquo;CareerLens &mdash; Job Capture &amp; Match&rdquo;</strong>{' '}
                browser extension. It describes what data you provide or authorize, how it is
                processed, and how you maintain full control over your records.
              </p>
            </section>

            <section className="privacy-section" aria-labelledby="policy-web-data">
              <h2 id="policy-web-data">2. Information We Collect (Web Platform)</h2>
              <p>
                When you use the CareerLens web application, we collect and process only the
                information needed to deliver skill verification, job matching, and interview
                preparation:
              </p>
              <ul className="privacy-list">
                <li>
                  <strong>Account Details:</strong> Your name, email address, and basic OAuth
                  profile provided when authenticating via Email OTP or Google Sign-In.
                </li>
                <li>
                  <strong>Resumes, Projects &amp; Job Descriptions:</strong> User-uploaded resumes,
                  project descriptions, and job descriptions (PDF, DOCX, images, and text)
                  processed for entity extraction, canonical skill normalization, and OCR.
                </li>
                <li>
                  <strong>Authorized GitHub Metadata:</strong> Repository languages, READMEs,
                  commit activity, and package/dependency manifests accessed only after you
                  explicitly connect GitHub.
                </li>
                <li>
                  <strong>Optional Recruitment Emails:</strong> Job- and placement-related emails
                  when you explicitly connect Gmail, Outlook, or dedicated email forwarding.
                </li>
                <li>
                  <strong>Assessments &amp; AI Mock Interviews:</strong> Assessment responses and AI
                  mock interview transcripts or spoken audio streams processed via the Gemini API to
                  evaluate competency and generate feedback.
                </li>
              </ul>
            </section>

            <section className="privacy-section" aria-labelledby="policy-extension">
              <h2 id="policy-extension">3. Chrome Extension Data Handling</h2>
              <p>
                The <strong>CareerLens &mdash; Job Capture &amp; Match</strong> browser extension
                operates strictly on user-initiated capture and authentication actions:
              </p>
              <ul className="privacy-list">
                <li>
                  <strong>Job Page &amp; Webmail Capture Only:</strong> The extension inspects
                  supported job board pages and webmail recruitment messages{' '}
                  <strong>only</strong> to detect and capture job descriptions at your request.
                </li>
                <li>
                  <strong>Session Token Sync:</strong> When you select{' '}
                  <em>&ldquo;Connect from Open CareerLens Tab&rdquo;</em>, the extension reads your
                  active CareerLens session token from{' '}
                  <span className="privacy-inline-code">careerlens.teamcodezilla.in</span> and stores
                  it locally in <span className="privacy-inline-code">chrome.storage</span> solely to
                  authenticate API requests to{' '}
                  <span className="privacy-inline-code">
                    https://api.careerlens.teamcodezilla.in
                  </span>
                  .
                </li>
                <li>
                  <strong>Strict Privacy Commitments:</strong> CareerLens performs{' '}
                  <strong>no background browsing-history tracking</strong>,{' '}
                  <strong>no data selling</strong>, <strong>no third-party advertising</strong>, and{' '}
                  <strong>no unauthorized background data collection</strong>.
                </li>
              </ul>
            </section>

            <section className="privacy-section" aria-labelledby="policy-google-limited-use">
              <h2 id="policy-google-limited-use">4. Google API Limited Use Disclosure</h2>
              <div className="privacy-callout">
                <p>
                  CareerLens&apos;s use and transfer to any other app of information received from
                  Google APIs adheres to the{' '}
                  <a
                    href="https://developers.google.com/terms/api-services-user-data-policy"
                    target="_blank"
                    rel="noreferrer"
                    style={{ textDecoration: 'underline', textUnderlineOffset: '0.2em' }}
                  >
                    Google API Services User Data Policy
                  </a>
                  , including the Limited Use requirements.
                </p>
              </div>
            </section>

            <section className="privacy-section" aria-labelledby="policy-security-deletion">
              <h2 id="policy-security-deletion">5. Data Storage, Security &amp; Deletion</h2>
              <ul className="privacy-list">
                <li>
                  <strong>Transport Security:</strong> All web, API, and real-time interview traffic
                  is transmitted over encrypted HTTPS/WSS connections.
                </li>
                <li>
                  <strong>Credential &amp; Token Protection:</strong> OAuth access tokens stored for
                  connected integrations are encrypted at rest.
                </li>
                <li>
                  <strong>Temporary File Cleanup:</strong> Uploaded resume files are removed from
                  temporary server storage immediately after text and skill extraction completes.
                </li>
                <li>
                  <strong>User Control &amp; Permanent Deletion:</strong> You can disconnect
                  GitHub, Gmail, or Outlook integrations, or permanently delete your account and all
                  associated workspace data, at any time from your Profile/Account settings.
                </li>
              </ul>
            </section>

            <section className="privacy-section" aria-labelledby="policy-contact">
              <h2 id="policy-contact">6. Contact</h2>
              <p>
                For privacy questions, compliance inquiries, or data deletion requests, contact{' '}
                <span className="privacy-inline-code">[YOUR_CONTACT_EMAIL]</span>.
              </p>
            </section>
          </article>
        </div>
      </main>

      <footer className="privacy-footer">
        <div className="privacy-footer-inner">
          <span>© 2026 CareerLens</span>
          <div className="privacy-footer-links">
            <Link to="/terms" className="privacy-footer-link">
              Terms of Service
            </Link>
            <Link to="/" className="privacy-footer-link">
              Return to CareerLens Home
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

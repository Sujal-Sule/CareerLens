import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, FileText } from 'lucide-react';
import '@fontsource-variable/manrope';
import '@fontsource/instrument-serif/400.css';
import '@fontsource/instrument-serif/400-italic.css';
import '../landing/landing.css';
import './privacy.css';

export default function TermsOfService() {
  useEffect(() => {
    const prevTitle = document.title;
    document.title = 'Terms of Service | CareerLens';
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
          <div className="privacy-footer-links">
            <Link to="/privacy" className="privacy-footer-link">
              Privacy Policy
            </Link>
            <Link to="/" className="privacy-back-link">
              <ArrowLeft size={16} aria-hidden="true" />
              <span>Back to Home</span>
            </Link>
          </div>
        </nav>
      </header>

      <main className="privacy-main">
        <div className="privacy-hero">
          <div className="privacy-meta-row">
            <FileText size={15} aria-hidden="true" />
            <span>Effective Date: December 2026</span>
          </div>
          <h1 className="privacy-title">
            Terms of <span className="serif">Service</span>
          </h1>
          <p className="privacy-lead">
            Terms governing access to and use of the CareerLens web platform, API, and browser
            extension.
          </p>
        </div>

        <div className="privacy-paper">
          <article className="privacy-article">
            <section className="privacy-section" aria-labelledby="terms-acceptance">
              <h2 id="terms-acceptance">1. Acceptance &amp; Scope</h2>
              <p>
                These Terms of Service apply to the CareerLens web application (
                <span className="privacy-inline-code">https://careerlens.teamcodezilla.in</span>),
                backend API (
                <span className="privacy-inline-code">https://api.careerlens.teamcodezilla.in</span>
                ), and the <strong>&ldquo;CareerLens &mdash; Job Capture &amp; Match&rdquo;</strong>{' '}
                browser extension. By accessing or using CareerLens, you agree to be bound by these
                terms and our{' '}
                <Link
                  to="/privacy"
                  style={{ textDecoration: 'underline', textUnderlineOffset: '0.2em' }}
                >
                  Privacy Policy
                </Link>
                .
              </p>
            </section>

            <section className="privacy-section" aria-labelledby="terms-service">
              <h2 id="terms-service">2. Description of Service &amp; AI Advisory Disclaimer</h2>
              <p>
                CareerLens provides skill-graph verification, resume and job-description analysis,
                application tracking, and AI-powered mock interviews. All match scores, readiness
                evaluations, skill confidence weights, and AI interview feedback are informational
                estimates only&mdash;CareerLens does not guarantee job placement, interview
                outcomes, or the accuracy, completeness, or availability of third-party job
                listings.
              </p>
            </section>

            <section className="privacy-section" aria-labelledby="terms-accounts">
              <h2 id="terms-accounts">3. Accounts &amp; Eligibility</h2>
              <p>
                Users sign in via Email OTP or Google Sign-In, must provide accurate account
                information, and are responsible for keeping their active sessions, passwords, and
                connected integration credentials secure.
              </p>
            </section>

            <section className="privacy-section" aria-labelledby="terms-content">
              <h2 id="terms-content">4. User Content &amp; Processing License</h2>
              <p>
                You retain ownership of all resumes, job descriptions, project data, assessment
                answers, and interview responses you submit. You grant CareerLens a limited,
                revocable license to parse, normalize, analyze, and process this content (including
                via third-party AI services such as the Gemini API) strictly to deliver platform
                features.
              </p>
            </section>

            <section className="privacy-section" aria-labelledby="terms-integrations">
              <h2 id="terms-integrations">5. Third-Party Integrations &amp; Browser Extension</h2>
              <ul className="privacy-list">
                <li>
                  <strong>Connected Services:</strong> Optional integrations (Google Sign-In,
                  GitHub, and Gmail/Outlook ingestion) remain subject to each provider&apos;s terms
                  and permissions and can be revoked at any time from Account settings.
                </li>
                <li>
                  <strong>Browser Extension Use:</strong> The CareerLens Chrome Extension is
                  intended strictly for personal job-posting capture on supported career sites and
                  webmail. You must not use it for automated mass scraping, spam, or violating any
                  third-party website&apos;s terms of service.
                </li>
              </ul>
            </section>

            <section className="privacy-section" aria-labelledby="terms-acceptable-use">
              <h2 id="terms-acceptable-use">6. Acceptable Use</h2>
              <p>
                You agree not to abuse API or AI rate limits, upload malware or harmful files,
                attempt unauthorized access to other users&apos; accounts or CareerLens
                infrastructure, bypass authentication or access controls, or resell platform output
                as an automated scraping service.
              </p>
            </section>

            <section className="privacy-section" aria-labelledby="terms-availability">
              <h2 id="terms-availability">7. Service Availability &amp; Termination</h2>
              <p>
                CareerLens is provided on an &ldquo;as is&rdquo; and &ldquo;as available&rdquo;
                basis and may experience scheduled downtime or maintenance windows. You may
                permanently delete your account and associated workspace data at any time from
                Account settings; CareerLens may suspend or terminate accounts that violate these
                terms.
              </p>
            </section>

            <section className="privacy-section" aria-labelledby="terms-liability">
              <h2 id="terms-liability">8. Limitation of Liability</h2>
              <p>
                To the maximum extent permitted by applicable law, CareerLens and its creators are
                not liable for any indirect, incidental, special, or consequential damages, missed
                job opportunities, data loss, or third-party service outages arising from your use of
                the platform.
              </p>
            </section>

            <section className="privacy-section" aria-labelledby="terms-contact">
              <h2 id="terms-contact">9. Changes &amp; Contact</h2>
              <p>
                Updated terms will be posted on this page with a revised effective date. For
                questions regarding these Terms of Service, contact{' '}
                <a
                  href="mailto:sujalsule31@gmail.com"
                  className="privacy-inline-code"
                  style={{ textDecoration: 'underline', textUnderlineOffset: '0.2em' }}
                >
                  sujalsule31@gmail.com
                </a>
                .
              </p>
            </section>
          </article>
        </div>
      </main>

      <footer className="privacy-footer">
        <div className="privacy-footer-inner">
          <span>© 2026 CareerLens</span>
          <div className="privacy-footer-links">
            <Link to="/privacy" className="privacy-footer-link">
              Privacy Policy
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

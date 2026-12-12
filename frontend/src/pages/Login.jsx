import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import '@fontsource-variable/manrope';
import '@fontsource/instrument-serif/400.css';
import '@fontsource/instrument-serif/400-italic.css';
import gsap from 'gsap';
import {
  ArrowLeft,
  ArrowUpRight,
  Eye,
  EyeOff,
  Loader2,
  MailCheck,
  Monitor,
  Moon,
  Pause,
  Play,
  Sun
} from 'lucide-react';
import { API_BASE } from '../utils/opportunityHelpers';
import { transitionNavigate } from '../utils/viewTransitionNavigate';
import { BrandMark } from '../landing/components/Brand';
import Roll from '../landing/components/Roll';
import './Login.css';

const TELEMETRY_SCENES = [
  {
    id: 'match',
    label: '01 // Job Match',
    score: 91,
    metricLabel: 'FIT SCORE',
    title: 'Backend Engineer · Vercel Partner',
    summary: '11 of 12 required skills backed by parsed resume projects, GitHub commits, and adaptive verification.',
    chips: ['Node.js · GitHub', 'Docker · Quiz 94%', 'MongoDB · Project']
  },
  {
    id: 'graph',
    label: '02 // Evidence Graph',
    score: 86,
    metricLabel: 'VERIFIED',
    title: 'Dynamic Multi-Source Provenance',
    summary: 'Resume OCR claims cross-checked against real repository AST, commit velocity, and test directories.',
    chips: ['FastAPI · 14 commits', 'React · Production UI', 'Redis · BullMQ']
  },
  {
    id: 'interview',
    label: '03 // Adaptive AI',
    score: 94,
    metricLabel: 'READINESS',
    title: 'Project-Grounded Interview Practice',
    summary: 'Role-specific follow-ups adapt live to your repository architecture and close weak-skill roadmap gaps.',
    chips: ['Follow-up · Latency', 'Rubric · 4 Criteria', 'Roadmap Updated']
  }
];

const getStoredScheme = () => {
  try {
    const val = localStorage.getItem('color-scheme');
    return val === 'light' || val === 'dark' ? val : null;
  } catch {
    return null;
  }
};

const syncSchemeDocument = (storedScheme, isDark) => {
  if (typeof document === 'undefined') return;
  const metaScheme = document.querySelector('meta[name="color-scheme"]');
  if (metaScheme) metaScheme.setAttribute('content', storedScheme ?? 'light dark');
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute('content', isDark ? '#09090B' : '#CCD6F0');
  document.documentElement.classList.toggle('dark', isDark);
};

const GoogleLogo = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3.01h3.87c2.26-2.08 3.56-5.15 3.56-8.66Z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3.01c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.96H1.28v3.1A12 12 0 0 0 12 24Z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.27A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.27v-3.1H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.37l4-3.1Z"
    />
    <path
      fill="#EA4335"
      d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.94 1.19 15.23 0 12 0A12 12 0 0 0 1.28 6.63l4 3.1C6.23 6.88 8.88 4.77 12 4.77Z"
    />
  </svg>
);

const Login = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialGoogleError = searchParams.get('googleError') || '';
  const initialGoogleCode = searchParams.get('googleCode') || '';

  const [mode, setMode] = useState('login');
  const [formData, setFormData] = useState({ name: '', email: '', password: '' });
  const [otpPending, setOtpPending] = useState(null);
  const [otpCode, setOtpCode] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState(initialGoogleError);
  const [infoNotice, setInfoNotice] = useState('');
  const [statusMessage, setStatusMessage] = useState(
    initialGoogleCode ? 'Completing Google sign-in...' : ''
  );
  const [submitting, setSubmitting] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(Boolean(initialGoogleCode));
  const [sceneIndex, setSceneIndex] = useState(0);
  const [scenePlaying, setScenePlaying] = useState(true);
  const [storedScheme, setStoredScheme] = useState(getStoredScheme);
  const [systemDark, setSystemDark] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches
  );

  const stageRef = useRef(null);
  const formRef = useRef(null);
  const otpFormRef = useRef(null);
  const idPrefix = useId();

  const isLogin = mode === 'login';
  const effectiveScheme = storedScheme ?? (systemDark ? 'dark' : 'light');
  const isDark = effectiveScheme === 'dark';
  const activeScene = TELEMETRY_SCENES[sceneIndex];

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e) => setSystemDark(e.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    syncSchemeDocument(storedScheme, isDark);
  }, [storedScheme, isDark]);

  useEffect(() => {
    if (resendCooldown <= 0) return undefined;
    const t = setTimeout(() => setResendCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(t);
  }, [resendCooldown]);

  useEffect(() => {
    if (!scenePlaying) return undefined;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return undefined;
    const timer = setInterval(() => {
      setSceneIndex((prev) => (prev + 1) % TELEMETRY_SCENES.length);
    }, 4400);
    return () => clearInterval(timer);
  }, [scenePlaying]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return undefined;

    const tween = gsap.from('.auth-stagger', {
      y: 18,
      opacity: 0,
      duration: 0.55,
      stagger: 0.07,
      ease: 'power3.out',
      clearProps: 'transform,opacity'
    });

    const onPointerMove = (e) => {
      const rect = el.getBoundingClientRect();
      el.style.setProperty('--mx', `${e.clientX - rect.left}px`);
      el.style.setProperty('--my', `${e.clientY - rect.top}px`);
    };
    el.addEventListener('pointermove', onPointerMove);

    return () => {
      tween.kill();
      el.removeEventListener('pointermove', onPointerMove);
    };
  }, []);

  useEffect(() => {
    const googleError = searchParams.get('googleError');
    const googleCode = searchParams.get('googleCode');

    if (googleError) {
      setSearchParams({}, { replace: true });
      return;
    }

    if (googleCode) {
      let active = true;
      fetch(`${API_BASE}/api/auth/google/exchange`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: googleCode })
      })
        .then(async (res) => {
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Google authentication failed');
          return data;
        })
        .then((data) => {
          if (!active) return;
          localStorage.setItem('token', data.token);
          if (data.user) localStorage.setItem('user', JSON.stringify(data.user));
          navigate('/dashboard', { replace: true });
        })
        .catch((err) => {
          if (!active) return;
          setError(err.message);
          setStatusMessage('');
          setGoogleBusy(false);
          setSearchParams({}, { replace: true });
        });

      return () => {
        active = false;
      };
    }
  }, [searchParams, navigate, setSearchParams]);

  const handleBackToOverview = useCallback(() => {
    try {
      sessionStorage.setItem('careerlens_booted', '1');
    } catch {}
    gsap.killTweensOf('.auth-stagger');
    transitionNavigate(navigate, '/', 'backward', { focusSelector: '#hero h1, .brand' });
  }, [navigate]);

  const cycleTheme = () => {
    const next = storedScheme === null ? 'light' : storedScheme === 'light' ? 'dark' : null;
    try {
      if (next === null) localStorage.removeItem('color-scheme');
      else localStorage.setItem('color-scheme', next);
    } catch {}
    setStoredScheme(next);
  };

  const switchMode = (nextMode) => {
    setMode(nextMode);
    setOtpPending(null);
    setOtpCode('');
    setError('');
    setInfoNotice('');
    setStatusMessage('');
  };

  const handleGoogleSignIn = () => {
    setError('');
    setGoogleBusy(true);
    window.location.assign(`${API_BASE}/api/auth/google`);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const form = formRef.current;
    if (form && !form.checkValidity()) {
      const firstInvalid = form.querySelector(':invalid');
      if (firstInvalid) firstInvalid.focus();
      form.reportValidity();
      return;
    }

    setError('');
    setInfoNotice('');
    setStatusMessage(isLogin ? 'Signing in...' : 'Sending verification code...');
    setSubmitting(true);

    const endpoint = isLogin ? '/api/auth/login' : '/api/auth/register';
    try {
      const response = await fetch(`${API_BASE}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          isLogin
            ? { email: formData.email.trim(), password: formData.password }
            : { name: formData.name.trim(), email: formData.email.trim(), password: formData.password }
        )
      });

      const data = await response.json();

      if (data.requiresOtp) {
        setOtpPending({
          email: data.email || formData.email.trim().toLowerCase(),
          delivery: data.delivery,
          devOtp: data.devOtp || ''
        });
        setOtpCode('');
        setResendCooldown(30);
        setInfoNotice(
          data.delivery === 'smtp'
            ? `A 6-digit verification code was sent to ${data.email}.`
            : 'SMTP credentials are not configured yet; use the local dev code below or check the API console.'
        );
        setStatusMessage('Enter the 6-digit verification code sent to your email.');
        setSubmitting(false);
        return;
      }

      if (!response.ok) {
        throw new Error(data.error || 'Authentication failed');
      }

      localStorage.setItem('token', data.token);
      if (data.user) {
        localStorage.setItem('user', JSON.stringify(data.user));
      }
      navigate('/dashboard');
    } catch (err) {
      setError(err.message);
      setStatusMessage('');
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    const form = otpFormRef.current;
    if (form && !form.checkValidity()) {
      const firstInvalid = form.querySelector(':invalid');
      if (firstInvalid) firstInvalid.focus();
      form.reportValidity();
      return;
    }

    setError('');
    setStatusMessage('Verifying code...');
    setSubmitting(true);

    try {
      const response = await fetch(`${API_BASE}/api/auth/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: otpPending.email,
          otp: otpCode.trim()
        })
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Invalid verification code');
      }

      localStorage.setItem('token', data.token);
      if (data.user) {
        localStorage.setItem('user', JSON.stringify(data.user));
      }
      navigate('/dashboard');
    } catch (err) {
      setError(err.message);
      setStatusMessage('');
      setSubmitting(false);
    }
  };

  const handleResendOtp = async () => {
    if (!otpPending?.email || resendCooldown > 0) return;
    setError('');
    setInfoNotice('');
    try {
      const response = await fetch(`${API_BASE}/api/auth/resend-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: otpPending.email })
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Could not resend verification code');
      }
      setOtpPending((prev) => ({
        ...prev,
        delivery: data.delivery,
        devOtp: data.devOtp || ''
      }));
      setResendCooldown(30);
      setInfoNotice(
        data.delivery === 'smtp'
          ? `Sent a fresh 6-digit verification code to ${otpPending.email}.`
          : 'Generated a fresh local verification code below.'
      );
    } catch (err) {
      setError(err.message);
    }
  };

  const headingId = `${idPrefix}-heading`;
  const nameId = `${idPrefix}-name`;
  const emailId = `${idPrefix}-email`;
  const emailHintId = `${idPrefix}-email-hint`;
  const emailErrId = `${idPrefix}-email-err`;
  const passwordId = `${idPrefix}-password`;
  const passwordHintId = `${idPrefix}-pw-hint`;
  const passwordErrId = `${idPrefix}-pw-err`;
  const pwWarnId = `${idPrefix}-pw-warn`;
  const otpId = `${idPrefix}-otp`;
  const otpHintId = `${idPrefix}-otp-hint`;
  const otpErrId = `${idPrefix}-otp-err`;

  const ThemeIcon = storedScheme === null ? Monitor : storedScheme === 'dark' ? Moon : Sun;
  const themeLabel = storedScheme === null ? 'System' : storedScheme === 'dark' ? 'Dark' : 'Light';

  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - activeScene.score / 100);

  return (
    <div ref={stageRef} className="auth-stage">
      <div className="auth-spotlight" aria-hidden="true" />
      <div className="auth-orbit-backdrop" aria-hidden="true" />

      <aside className="auth-showcase" aria-label="CareerLens overview">
        <div className="auth-showcase-top auth-stagger">
          <button
            type="button"
            className="auth-brand-btn"
            onClick={handleBackToOverview}
            aria-label="Back to CareerLens overview"
          >
            <BrandMark />
            <span>
              CareerLens<span className="brand-period">.</span>
            </span>
          </button>
        </div>

        <div className="auth-hero-copy auth-stagger">
          <h2 className="auth-display-heading">
            Proof beats promises. Enter your{' '}
            <span className="serif-em">skill intelligence</span> engine.
          </h2>
          <p className="auth-lead">
            Connect your resume, GitHub authorship, inbox capture, adaptive assessments, and AI interview history inside one auditable career workspace.
          </p>
        </div>

        <div className="auth-telemetry-panel auth-stagger">
          <div className="auth-telemetry-bar">
            <div className="auth-stage-pills" role="group" aria-label="Preview modes">
              {TELEMETRY_SCENES.map((scene, idx) => (
                <button
                  key={scene.id}
                  type="button"
                  className="auth-stage-pill"
                  aria-pressed={idx === sceneIndex}
                  onClick={() => setSceneIndex(idx)}
                >
                  {scene.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="auth-cycle-btn"
              onClick={() => setScenePlaying((p) => !p)}
              aria-label={scenePlaying ? 'Pause telemetry cycling' : 'Resume telemetry cycling'}
            >
              {scenePlaying ? <Pause size={13} aria-hidden="true" /> : <Play size={13} aria-hidden="true" />}
            </button>
          </div>

          <div className="auth-telemetry-body">
            <div className="auth-ring-box">
              <svg className="auth-ring-svg" width="108" height="108" viewBox="0 0 108 108" aria-hidden="true">
                <circle className="auth-ring-track" cx="54" cy="54" r={radius} />
                <circle
                  className="auth-ring-fill"
                  cx="54"
                  cy="54"
                  r={radius}
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                />
              </svg>
              <div className="auth-ring-score">
                <strong>{activeScene.score}%</strong>
                <span>{activeScene.metricLabel}</span>
              </div>
            </div>

            <div className="auth-telemetry-copy">
              <h3>{activeScene.title}</h3>
              <p>{activeScene.summary}</p>
              <div className="auth-proof-chips">
                {activeScene.chips.map((chip) => (
                  <span key={chip} className="auth-proof-chip">
                    {chip}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="auth-showcase-bottom auth-stagger">
          <span>REACT · EXPRESS · FASTAPI · MONGODB</span>
          <span>PER-USER ISOLATED WORKSPACE</span>
        </div>
      </aside>

      <main className="auth-panel-side">
        <div className="auth-topbar auth-stagger">
          <div className="auth-top-left">
            <button
              type="button"
              className="auth-mobile-brand"
              onClick={handleBackToOverview}
              aria-label="Back to CareerLens overview"
            >
              <BrandMark />
              <span>CareerLens.</span>
            </button>
            <button
              type="button"
              className="auth-back-pill"
              onClick={handleBackToOverview}
            >
              <ArrowLeft size={14} aria-hidden="true" />
              <Roll>Back to overview</Roll>
            </button>
          </div>

          <button
            type="button"
            className="auth-theme-pill"
            onClick={cycleTheme}
            aria-label={`Theme: ${themeLabel}. Click to switch theme.`}
          >
            <ThemeIcon size={14} aria-hidden="true" />
            <span>{themeLabel}</span>
          </button>
        </div>

        <div className="auth-linear-pane auth-stagger">
          {otpPending ? (
            <>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', marginBottom: '12px', color: 'var(--accent-status)', fontWeight: 600, fontSize: '0.84rem' }}>
                <MailCheck size={18} aria-hidden="true" />
                <span>Verify email ownership</span>
              </div>
              <h1 id={headingId} className="auth-title">
                Check your inbox
              </h1>
              <p className="auth-subtitle">
                Enter the 6-digit verification code sent to <strong>{otpPending.email}</strong> to confirm this email belongs to you.
              </p>

              {error && (
                <div className="cl-banner error" role="alert" style={{ marginBottom: '16px', fontSize: '0.84rem' }}>
                  {error}
                </div>
              )}

              {infoNotice && (
                <div className="cl-banner" role="status" style={{ marginBottom: '16px', fontSize: '0.84rem' }}>
                  <div>{infoNotice}</div>
                  {otpPending.devOtp && (
                    <div style={{ marginTop: '6px', fontFamily: 'var(--auth-mono)', fontWeight: 700 }}>
                      Dev verification code: {otpPending.devOtp}
                    </div>
                  )}
                </div>
              )}

              <form
                ref={otpFormRef}
                onSubmit={handleVerifyOtp}
                aria-labelledby={headingId}
                className="auth-form"
              >
                <div className="auth-field">
                  <label htmlFor={otpId} className="auth-label">
                    Verification code <span aria-hidden="true">*</span>
                  </label>
                  <p id={otpHintId} className="auth-hint" style={{ margin: 0 }}>
                    Enter the 6-digit code sent to your email address.
                  </p>
                  <input
                    id={otpId}
                    name="otp"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="\d{6}"
                    maxLength={6}
                    required
                    enterKeyHint="done"
                    aria-describedby={otpHintId}
                    data-error={otpErrId}
                    className="auth-input auth-otp-input"
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  />
                  <span id={otpErrId} className="auth-err-text">
                    Please enter the exact 6-digit numeric code.
                  </span>
                </div>

                <button
                  type="submit"
                  className="auth-submit-cta"
                  disabled={submitting}
                >
                  {submitting && <Loader2 size={17} className="cl-spin" aria-hidden="true" />}
                  <Roll>Verify & Continue</Roll>
                  <ArrowUpRight size={16} aria-hidden="true" />
                </button>

                <div className="auth-otp-actions">
                  <button
                    type="button"
                    className="auth-text-action"
                    disabled={resendCooldown > 0}
                    onClick={handleResendOtp}
                  >
                    {resendCooldown > 0 ? `Resend code in ${resendCooldown}s` : 'Resend code'}
                  </button>
                  <button
                    type="button"
                    className="auth-text-action"
                    onClick={() => {
                      setOtpPending(null);
                      setOtpCode('');
                      setError('');
                      setInfoNotice('');
                    }}
                  >
                    Use a different email
                  </button>
                </div>

                <div className="visually-hidden" aria-live="polite">
                  {statusMessage}
                </div>
              </form>
            </>
          ) : (
            <>
              <div className="auth-tabs" role="tablist" aria-label="Authentication mode">
                <button
                  type="button"
                  role="tab"
                  aria-selected={isLogin}
                  className="auth-tab"
                  onClick={() => switchMode('login')}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={!isLogin}
                  className="auth-tab"
                  onClick={() => switchMode('register')}
                >
                  Create Account
                </button>
              </div>

              <h1 id={headingId} className="auth-title">
                {isLogin ? 'Sign in to CareerLens' : 'Create your workspace'}
              </h1>
              <p className="auth-subtitle">
                {isLogin
                  ? 'Access your skill graph, matched jobs, and readiness roadmap.'
                  : 'Create an account and verify your email address via 6-digit OTP.'}
              </p>

              {error && (
                <div className="cl-banner error" role="alert" style={{ marginBottom: '16px', fontSize: '0.84rem' }}>
                  {error}
                </div>
              )}

              <button
                type="button"
                className="auth-google-cta"
                onClick={handleGoogleSignIn}
                disabled={googleBusy || submitting}
              >
                {googleBusy ? <Loader2 size={18} className="cl-spin" aria-hidden="true" /> : <GoogleLogo />}
                <Roll>{googleBusy ? 'Connecting to Google...' : 'Continue with Google'}</Roll>
              </button>

              <div className="auth-sep" aria-hidden="true">
                <span>or use email & password</span>
              </div>

              <form
                ref={formRef}
                onSubmit={handleSubmit}
                aria-labelledby={headingId}
                className="auth-form"
              >
                {!isLogin && (
                  <div className="auth-field">
                    <label htmlFor={nameId} className="auth-label">
                      Full name <span aria-hidden="true">*</span>
                    </label>
                    <input
                      id={nameId}
                      name="name"
                      type="text"
                      required
                      autoComplete="name"
                      enterKeyHint="next"
                      pattern="[\p{L}\.\-\s']+"
                      className="auth-input"
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    />
                    <span className="auth-err-text">
                      Enter your full name using letters, spaces, hyphens, or periods.
                    </span>
                  </div>
                )}

                <div className="auth-field">
                  <label htmlFor={emailId} className="auth-label">
                    Email address <span aria-hidden="true">*</span>
                  </label>
                  <span id={emailHintId} className="auth-hint">
                    Format: you@example.com
                  </span>
                  <input
                    id={emailId}
                    name="email"
                    type="email"
                    required
                    autoComplete="username"
                    spellCheck={false}
                    autoCorrect="off"
                    autoCapitalize="none"
                    enterKeyHint="next"
                    aria-describedby={emailHintId}
                    data-error={emailErrId}
                    className="auth-input"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  />
                  <span id={emailErrId} className="auth-err-text">
                    Enter a valid email address in the format you@example.com.
                  </span>
                </div>

                <div className="auth-field">
                  <label htmlFor={passwordId} className="auth-label">
                    Password <span aria-hidden="true">*</span>
                  </label>
                  <span id={passwordHintId} className="auth-hint">
                    Minimum 6 characters. Pasting is enabled.
                  </span>
                  <div className="auth-pw-row">
                    <input
                      id={passwordId}
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      autoComplete={isLogin ? 'current-password' : 'new-password'}
                      enterKeyHint="done"
                      aria-describedby={passwordHintId}
                      data-error={passwordErrId}
                      className="auth-input"
                      value={formData.password}
                      onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                    />
                    <button
                      type="button"
                      className="auth-pw-btn"
                      aria-pressed={showPassword}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      aria-describedby={pwWarnId}
                      onClick={() => setShowPassword((prev) => !prev)}
                    >
                      {showPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                    </button>
                  </div>
                  <span id={passwordErrId} className="auth-err-text">
                    Password must be at least 6 characters long.
                  </span>
                  <span id={pwWarnId} className="visually-hidden">
                    Warning: this will display your password on the screen.
                  </span>
                </div>

                <button
                  type="submit"
                  className="auth-submit-cta"
                  disabled={submitting || googleBusy}
                >
                  {submitting && <Loader2 size={17} className="cl-spin" aria-hidden="true" />}
                  <Roll>{isLogin ? 'Sign In' : 'Create Account'}</Roll>
                  <ArrowUpRight size={16} aria-hidden="true" />
                </button>

                <div className="visually-hidden" aria-live="polite">
                  {statusMessage}
                </div>
              </form>
            </>
          )}

          <p className="auth-legal-note">
            By continuing, you agree to our <Link to="/terms">Terms of Service</Link> and{' '}
            <Link to="/privacy">Privacy Policy</Link>.
          </p>
        </div>

        <div className="auth-foot auth-stagger">
          <span>OTP EMAIL VERIFICATION</span>
          <span>GOOGLE OAUTH 2.0 · JWT SESSIONS</span>
        </div>
      </main>
    </div>
  );
};

export default Login;

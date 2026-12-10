import { type FormEvent, useEffect, useState } from 'react';
import { ApiError, type AuthSession, api } from '../api/client.ts';
import { type DbState, useTickedClock } from '../components/ClockSync.tsx';
import type { ClockAnchor } from '../lib/format.ts';

interface LoginPageProps {
  nodeName: string;
  dbState: DbState;
  clockAnchor: ClockAnchor | null;
  initialError?: string;
  onSuccess: (session: AuthSession) => void;
  onRefreshHealth: () => Promise<void>;
}

export function LoginPage({
  nodeName,
  dbState,
  clockAnchor,
  initialError = '',
  onSuccess,
  onRefreshHealth,
}: LoginPageProps) {
  const { cloudHms } = useTickedClock(clockAnchor);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState(initialError);
  const [submitting, setSubmitting] = useState(false);
  const [loadingText, setLoadingText] = useState('Signing in...');

  useEffect(() => {
    document.title = 'Sign in | wa-sister';
  }, []);

  useEffect(() => {
    if (initialError) {
      setError(initialError);
    }
  }, [initialError]);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const idVal = identifier.trim();
    if (!idVal || !password) {
      setError('Enter your username or email and password.');
      return;
    }

    setError('');
    setSubmitting(true);
    setLoadingText('Signing in...');

    const coldTimer = window.setTimeout(() => {
      setLoadingText('Waking Neon database...');
    }, 400);

    try {
      const session = await api.login(idVal, password);
      onSuccess(session);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401) {
          setError('Invalid username/email or password.');
        } else if (err.status === 503) {
          setError('Cloud database unreachable (HTTP 503). Verify Neon connectivity and retry.');
          void onRefreshHealth();
        } else if (err.status === 0) {
          setError('Local App Server unreachable. Ensure npm run dev:app is running.');
          void onRefreshHealth();
        } else {
          setError(err.message);
        }
      } else {
        setError('Sign in failed.');
      }
    } finally {
      window.clearTimeout(coldTimer);
      setSubmitting(false);
    }
  }

  let dbLabel = 'Connected';
  let dbClass = 'health-val';
  let clockClass = 'health-val tabular';
  let clockDisplay = cloudHms || '--:--:--';

  if (dbState === 'connecting') {
    dbLabel = 'Checking...';
  } else if (dbState === 'waking') {
    dbLabel = 'Waking Neon database...';
    dbClass = 'health-val is-warn';
  } else if (dbState === 'unreachable') {
    dbLabel = 'Unreachable (503)';
    dbClass = 'health-val is-error';
    clockClass = 'health-val tabular is-error';
    clockDisplay = 'Unavailable';
  } else if (dbState === 'offline') {
    dbLabel = 'App server offline';
    dbClass = 'health-val is-error';
    clockClass = 'health-val tabular is-error';
    clockDisplay = 'Unavailable';
  }

  return (
    <main id="loginView" className="login-view">
      <section className="login-sheet" aria-labelledby="loginHeading">
        <div className="login-rail">
          <div>
            <div className="brand-lockup">
              <span className="brand-mark" aria-hidden="true">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                  <circle cx="9" cy="10" r="1" fill="currentColor" />
                  <circle cx="15" cy="10" r="1" fill="currentColor" />
                </svg>
              </span>
              <span className="brand-wordmark">wa-sister</span>
            </div>
            <p className="login-purpose">
              Private text messaging synced to the Neon cloud clock.
            </p>
          </div>

          <div className="node-health" aria-label="Node health status">
            <div className="health-row">
              <span className="health-key">Local node</span>
              <span id="loginNodeName" className="health-val tabular">
                {nodeName}
              </span>
            </div>
            <div className="health-row">
              <span className="health-key">Cloud database</span>
              <span id="loginDbStatus" className={dbClass}>
                {dbLabel}
                {dbState === 'unreachable' || dbState === 'offline' ? (
                  <button
                    type="button"
                    className="health-retry-btn"
                    onClick={() => void onRefreshHealth()}
                  >
                    Retry
                  </button>
                ) : null}
              </span>
            </div>
            <div className="health-row">
              <span className="health-key">Cloud clock</span>
              <span id="loginCloudClock" className={clockClass}>
                {clockDisplay}
              </span>
            </div>
          </div>
        </div>

        <div className="login-form-pane">
          <h1 id="loginHeading" className="login-title">
            Sign in
          </h1>

          <div id="loginAlert" className="alert alert-danger login-alert" role="alert" hidden={!error}>
            {error}
          </div>

          <form id="loginForm" noValidate onSubmit={handleSubmit}>
            <div className="field">
              <label htmlFor="identifier">Username or email</label>
              <input
                id="identifier"
                name="identifier"
                type="text"
                className="text-input"
                autoComplete="username"
                spellCheck={false}
                autoCapitalize="none"
                autoCorrect="off"
                enterKeyHint="next"
                placeholder="bagas or bagas@student.uns.ac.id"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="password">Password</label>
              <div className="password-wrap">
                <input
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  className="text-input"
                  autoComplete="current-password"
                  enterKeyHint="done"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                <button
                  id="passwordToggle"
                  type="button"
                  className="password-toggle"
                  aria-pressed={showPassword}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword((prev) => !prev)}
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>

            <button
              id="loginSubmit"
              type="submit"
              className="btn btn-primary login-submit"
              disabled={submitting}
            >
              <span id="loginSpinner" className="spinner" aria-hidden="true" hidden={!submitting} />
              <span id="loginSubmitText">{submitting ? loadingText : 'Sign in'}</span>
            </button>
          </form>

          <p className="login-note">Pre-seeded team accounts only. Self-registration is disabled.</p>
        </div>
      </section>
    </main>
  );
}

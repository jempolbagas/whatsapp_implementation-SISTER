import { useCallback, useEffect, useState } from 'react';
import {
  ApiError,
  type AuthSession,
  type HealthResponse,
  api,
  clearSession,
  loadSession,
  saveSession,
} from './api/client.ts';
import { type ClockAnchor, computeTickedClock, formatHms } from './lib/format.ts';
import { ChatPage } from './pages/ChatPage.tsx';
import { type DbState, LoginPage } from './pages/LoginPage.tsx';

export function App() {
  const [session, setSession] = useState<AuthSession | null>(() => loadSession());
  const [loginNotice, setLoginNotice] = useState('');
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [dbState, setDbState] = useState<DbState>('connecting');
  const [clockAnchor, setClockAnchor] = useState<ClockAnchor | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const refreshHealth = useCallback(async () => {
    const wakingTimer = window.setTimeout(() => {
      setDbState((prev) => (prev === 'connecting' ? 'waking' : prev));
    }, 350);

    try {
      const data = await api.getHealth();
      setHealth(data);
      const now = Date.now();
      if (data.dbReachable && data.cloudDbTime) {
        setDbState('connected');
        const cloudMs = Date.parse(data.cloudDbTime);
        const localMs = Date.parse(data.localSystemTime);
        setClockAnchor({
          baseCloudMs: Number.isNaN(cloudMs) ? now : cloudMs,
          baseLocalMs: Number.isNaN(localMs) ? now + data.clockSkewMs : localMs,
          fetchedAtMs: now,
          clockSkewMs: data.clockSkewMs,
        });
      } else {
        setDbState('unreachable');
      }
    } catch {
      setDbState('offline');
    } finally {
      window.clearTimeout(wakingTimer);
    }
  }, []);

  const syncCloudTime = useCallback((cloudDbTimeIso: string) => {
    const cloudMs = Date.parse(cloudDbTimeIso);
    if (Number.isNaN(cloudMs)) return;
    const now = Date.now();
    setClockAnchor((prev) => {
      const skew = prev?.clockSkewMs ?? 0;
      return {
        baseCloudMs: cloudMs,
        baseLocalMs: now + skew,
        fetchedAtMs: now,
        clockSkewMs: skew,
      };
    });
  }, []);

  // Verify restored session on mount
  useEffect(() => {
    if (!session) return;
    const controller = new AbortController();
    api
      .getMe(session.token, controller.signal)
      .then((res) => {
        const updated = { token: session.token, user: res.user };
        saveSession(updated);
        setSession(updated);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 401) {
          clearSession();
          setSession(null);
          setLoginNotice(
            err.code === 'USER_NOT_FOUND'
              ? 'Session invalidated (HTTP 401): user record missing after database wipe.'
              : 'Session expired. Please sign in again.',
          );
        }
      });
    return () => controller.abort();
    // Run only once for initial session verification
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void refreshHealth();
  }, [refreshHealth]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const nodeName = health?.nodeName ?? 'local-app-server';
  const clockSkewMs = clockAnchor?.clockSkewMs ?? health?.clockSkewMs ?? 0;

  let cloudHms = formatHms(new Date(nowMs));
  let localHms = formatHms(new Date(nowMs + clockSkewMs));
  if (clockAnchor) {
    const ticked = computeTickedClock(clockAnchor, nowMs);
    cloudHms = formatHms(ticked.cloudNow);
    localHms = formatHms(ticked.localNow);
  }

  function handleLoginSuccess(nextSession: AuthSession) {
    saveSession(nextSession);
    setLoginNotice('');
    setSession(nextSession);
    void refreshHealth();
  }

  function handleLogout(reason = '') {
    clearSession();
    setSession(null);
    setLoginNotice(reason);
    void refreshHealth();
  }

  if (!session) {
    return (
      <LoginPage
        nodeName={nodeName}
        dbState={dbState}
        cloudClockHms={cloudHms}
        initialError={loginNotice}
        onSuccess={handleLoginSuccess}
        onRefreshHealth={refreshHealth}
      />
    );
  }

  return (
    <ChatPage
      session={session}
      nodeName={nodeName}
      clockSkewMs={clockSkewMs}
      cloudHms={cloudHms}
      localHms={localHms}
      onRefreshHealth={refreshHealth}
      onSyncCloudTime={syncCloudTime}
      onLogout={handleLogout}
    />
  );
}

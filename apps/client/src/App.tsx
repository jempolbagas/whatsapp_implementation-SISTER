import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ApiError,
  type AuthSession,
  type HealthResponse,
  api,
  clearSession,
  loadSession,
  saveSession,
} from './api/client.ts';
import type { DbState } from './components/ClockSync.tsx';
import {
  type ClockAnchor,
  resolveEffectiveClockSkewMs,
  updateClockAnchorFromCloudTime,
} from './lib/format.ts';
import { ChatPage } from './pages/ChatPage.tsx';
import { LoginPage } from './pages/LoginPage.tsx';

export function App() {
  const [session, setSession] = useState<AuthSession | null>(() => loadSession());
  const [loginNotice, setLoginNotice] = useState('');
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [dbState, setDbState] = useState<DbState>('connecting');
  const [clockAnchor, setClockAnchor] = useState<ClockAnchor | null>(null);
  const authVerifyAbortRef = useRef<AbortController | null>(null);
  const activeTokenRef = useRef<string | null>(session?.token ?? null);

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
        const effectiveSkewMs = resolveEffectiveClockSkewMs(
          data.clockSkewMs,
          data.localSystemTime,
          data.cloudDbTime,
        );
        setClockAnchor({
          baseCloudMs: Number.isNaN(cloudMs) ? now : cloudMs,
          baseLocalMs: Number.isNaN(localMs) ? now + effectiveSkewMs : localMs,
          fetchedAtMs: now,
          clockSkewMs: effectiveSkewMs,
        });
      } else {
        setDbState('unreachable');
        setClockAnchor(null);
      }
    } catch {
      setDbState('offline');
      setClockAnchor(null);
    } finally {
      window.clearTimeout(wakingTimer);
    }
  }, []);

  const syncCloudTime = useCallback((cloudDbTimeIso: string) => {
    if (Number.isNaN(Date.parse(cloudDbTimeIso))) return;
    const now = Date.now();
    setDbState('connected');
    setClockAnchor((prev) => updateClockAnchorFromCloudTime(prev, cloudDbTimeIso, now));
  }, []);

  // Verify restored session on mount
  useEffect(() => {
    if (!session) return;
    const initialToken = session.token;
    const controller = new AbortController();
    authVerifyAbortRef.current = controller;
    api
      .getMe(initialToken, controller.signal)
      .then((res) => {
        if (controller.signal.aborted || activeTokenRef.current !== initialToken) return;
        const updated = { token: initialToken, user: res.user };
        saveSession(updated);
        setSession(updated);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted || activeTokenRef.current !== initialToken) return;
        if (err instanceof ApiError && err.status === 401) {
          activeTokenRef.current = null;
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

  const nodeName = health?.nodeName ?? 'local-app-server';

  function handleLoginSuccess(nextSession: AuthSession) {
    authVerifyAbortRef.current?.abort();
    activeTokenRef.current = nextSession.token;
    saveSession(nextSession);
    setLoginNotice('');
    setSession(nextSession);
    void refreshHealth();
  }

  function handleLogout(reason = '') {
    authVerifyAbortRef.current?.abort();
    activeTokenRef.current = null;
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
        clockAnchor={clockAnchor}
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
      dbState={dbState}
      clockAnchor={clockAnchor}
      onRefreshHealth={refreshHealth}
      onSyncCloudTime={syncCloudTime}
      onLogout={handleLogout}
    />
  );
}

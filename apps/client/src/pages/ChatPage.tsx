import {
  type FormEvent,
  type KeyboardEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  ApiError,
  type AuthSession,
  type BackupRequestItem,
  type MessageItem,
  type PeerUser,
  api,
  clearSession,
} from '../api/client.ts';
import { ClockSyncPopover, type DbState } from '../components/ClockSync.tsx';
import { type ClockAnchor, formatHm, formatHms, shortChecksum } from '../lib/format.ts';

interface BannerState {
  type: 'success' | 'warning' | 'danger';
  heading: string;
  detail?: string;
  showLoginAction?: boolean;
}

interface ChatPageProps {
  session: AuthSession;
  nodeName: string;
  dbState: DbState;
  clockAnchor: ClockAnchor | null;
  onRefreshHealth: () => Promise<void>;
  onSyncCloudTime: (cloudDbTimeIso: string) => void;
  onLogout: (reason?: string) => void;
}

export function ChatPage({
  session,
  nodeName,
  dbState,
  clockAnchor,
  onRefreshHealth,
  onSyncCloudTime,
  onLogout,
}: ChatPageProps) {
  const [peers, setPeers] = useState<PeerUser[]>([]);
  const [peersLoading, setPeersLoading] = useState(true);
  const [peersError, setPeersError] = useState<string | null>(null);
  const [selectedPeerId, setSelectedPeerId] = useState<number | null>(null);
  const [threads, setThreads] = useState<Record<number, MessageItem[]>>({});
  const [loadedThreads, setLoadedThreads] = useState<Record<number, boolean>>({});
  const [lastAnimatedMsgId, setLastAnimatedMsgId] = useState<number | null>(null);
  const [banner, setBanner] = useState<BannerState | null>(null);
  const [wiped, setWiped] = useState(false);
  const [backupLoading, setBackupLoading] = useState(false);
  const [pendingBackupRequest, setPendingBackupRequest] = useState<BackupRequestItem | null>(null);
  const [manualRefreshing, setManualRefreshing] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);

  const messagesScrollRef = useRef<HTMLDivElement>(null);
  const messageInputRef = useRef<HTMLTextAreaElement>(null);
  const drawerCloseBtnRef = useRef<HTMLButtonElement>(null);
  const mobilePeersBtnRef = useRef<HTMLButtonElement>(null);
  const isNearBottomRef = useRef(true);
  const activePeerIdRef = useRef<number | null>(null);
  const threadVersionRef = useRef(0);
  const manualRefreshAbortRef = useRef<AbortController | null>(null);
  const prevLastMsgIdRef = useRef<number | null>(null);

  const activePeer = peers.find((p) => p.id === selectedPeerId) ?? null;
  const pendingBackupId = pendingBackupRequest?.id ?? null;

  useEffect(() => {
    document.title = (activePeer ? `${activePeer.username} | ` : '') + 'wa-sister';
  }, [activePeer]);

  const applyBackupOutcome = useCallback((req: BackupRequestItem) => {
    setPendingBackupRequest(null);
    if (req.status === 'approved') {
      setBanner({
        type: 'success',
        heading: 'Backup approved and saved to Backup PC',
        detail: req.snapshot
          ? `${req.snapshot.filename} · ${req.snapshot.counts.messages} messages · sha256: ${shortChecksum(req.snapshot.checksumSha256)}`
          : undefined,
      });
    } else if (req.status === 'rejected') {
      setBanner({
        type: 'danger',
        heading: 'Backup request rejected by Backup Manager',
        detail: req.decisionReason
          ? `Reason: ${req.decisionReason}`
          : 'No reason provided. You can submit a new backup request.',
      });
    }
  }, []);

  const handleUnauthorized = useCallback((err: ApiError) => {
    clearSession();
    setPendingBackupRequest(null);
    setWiped(true);
    setBanner({
      type: 'danger',
      heading: 'Session invalidated (HTTP 401)',
      detail:
        err.code === 'USER_NOT_FOUND'
          ? 'Your user record is missing from Neon. The cloud database may have been wiped for recovery.'
          : 'Your session expired or is no longer valid. Sign in again.',
      showLoginAction: true,
    });
  }, []);

  const handleApiFailure = useCallback(
    (err: unknown, fallbackHeading: string) => {
      if (err instanceof ApiError) {
        if (err.status === 401) {
          handleUnauthorized(err);
          return;
        }
        if (err.status === 503) {
          setBanner({
            type: 'danger',
            heading: 'Cloud database unavailable (HTTP 503)',
            detail:
              'Neon database is temporarily unreachable. Polling will resume once connectivity returns.',
          });
          return;
        }
        setBanner({
          type: 'danger',
          heading: fallbackHeading,
          detail: err.message,
        });
        return;
      }
      setBanner({
        type: 'danger',
        heading: fallbackHeading,
      });
    },
    [handleUnauthorized],
  );

  // Load peers on mount
  useEffect(() => {
    const controller = new AbortController();
    setPeersLoading(true);
    setPeersError(null);

    api
      .getUsers(session.token, controller.signal)
      .then((res) => {
        const list = res.users.filter((u) => u.id !== session.user.id);
        setPeers(list);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 401) {
          handleUnauthorized(err);
          setPeersError('Session invalidated.');
        } else {
          setPeersError('Could not load team users.');
          handleApiFailure(err, 'Failed to load team users');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setPeersLoading(false);
        }
      });

    return () => controller.abort();
  }, [session.token, session.user.id, handleUnauthorized, handleApiFailure]);

  // Restore any pending backup request on mount
  useEffect(() => {
    if (wiped) return;
    const controller = new AbortController();

    api
      .getLatestBackupRequest(session.token, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        if (res.request?.status === 'pending') {
          setPendingBackupRequest(res.request);
          setBanner({
            type: 'warning',
            heading: 'Waiting for Backup Manager approval',
            detail: `Request #${res.request.id} submitted at ${formatHms(new Date(res.request.createdAt))} · Checking status every 2s...`,
          });
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 401) {
          handleUnauthorized(err);
        }
      });

    return () => controller.abort();
  }, [session.token, wiped, handleUnauthorized]);

  // 2-second backup status polling while a backup request is pending
  useEffect(() => {
    if (pendingBackupId === null || wiped) return;

    const controller = new AbortController();
    let inFlight = false;

    const checkBackupStatus = async () => {
      if (inFlight || controller.signal.aborted) return;
      inFlight = true;
      try {
        const res = await api.getLatestBackupRequest(session.token, controller.signal);
        if (controller.signal.aborted) return;
        if (res.request === null) {
          setPendingBackupRequest(null);
        } else if (res.request.status !== 'pending') {
          applyBackupOutcome(res.request);
        } else if (res.request.id !== pendingBackupId) {
          setPendingBackupRequest(res.request);
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 401) {
          handleUnauthorized(err);
        } else if (err instanceof ApiError && err.status === 503) {
          handleApiFailure(err, 'Failed to check backup status');
        }
      } finally {
        inFlight = false;
      }
    };

    const intervalId = window.setInterval(() => {
      void checkBackupStatus();
    }, 2000);

    return () => {
      controller.abort();
      window.clearInterval(intervalId);
    };
  }, [pendingBackupId, session.token, wiped, applyBackupOutcome, handleUnauthorized, handleApiFailure]);

  const fetchThread = useCallback(
    async (peerId: number, version: number, signal: AbortSignal) => {
      try {
        const res = await api.getMessages(session.token, peerId, signal);
        if (
          signal.aborted ||
          activePeerIdRef.current !== peerId ||
          threadVersionRef.current !== version
        ) {
          return;
        }
        onSyncCloudTime(res.cloudDbTime);
        setThreads((prev) => ({ ...prev, [peerId]: res.messages }));
        setLoadedThreads((prev) => ({ ...prev, [peerId]: true }));

        const latest = res.messages.length > 0 ? res.messages[res.messages.length - 1] : null;
        if (
          latest &&
          prevLastMsgIdRef.current !== null &&
          latest.id !== prevLastMsgIdRef.current
        ) {
          setLastAnimatedMsgId(latest.id);
        }
        prevLastMsgIdRef.current = latest ? latest.id : null;
      } catch (err) {
        if (signal.aborted || activePeerIdRef.current !== peerId) return;
        handleApiFailure(err, 'Failed to load messages');
      }
    },
    [session.token, onSyncCloudTime, handleApiFailure],
  );

  // 2-second polling when a peer is active
  useEffect(() => {
    if (!selectedPeerId || wiped) return;

    const controller = new AbortController();
    activePeerIdRef.current = selectedPeerId;
    const existing = threads[selectedPeerId];
    prevLastMsgIdRef.current =
      existing && existing.length > 0 ? existing[existing.length - 1].id : null;

    let inFlight = false;
    const runPoll = async () => {
      if (inFlight || controller.signal.aborted) return;
      inFlight = true;
      try {
        await fetchThread(selectedPeerId, threadVersionRef.current, controller.signal);
      } finally {
        inFlight = false;
      }
    };

    void runPoll();

    const intervalId = window.setInterval(() => {
      void runPoll();
    }, 2000);

    return () => {
      controller.abort();
      window.clearInterval(intervalId);
      manualRefreshAbortRef.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedPeerId, session.token, wiped, fetchThread]);

  // Mobile drawer Escape key
  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDrawerOpen(false);
        mobilePeersBtnRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  // Smart auto-scroll when thread opens or new messages arrive while near bottom
  const activeMessages = selectedPeerId ? threads[selectedPeerId] ?? [] : [];
  const activeLoaded = selectedPeerId ? Boolean(loadedThreads[selectedPeerId]) : false;
  const lastMsgId = activeMessages.length > 0 ? activeMessages[activeMessages.length - 1].id : null;

  function handleMessagesScroll() {
    const el = messagesScrollRef.current;
    if (!el) return;
    isNearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  }

  useEffect(() => {
    const el = messagesScrollRef.current;
    if (!el || !selectedPeerId || !isNearBottomRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [selectedPeerId, activeLoaded, lastMsgId]);

  function openMobileDrawer() {
    setDrawerOpen(true);
    window.requestAnimationFrame(() => drawerCloseBtnRef.current?.focus());
  }

  function closeMobileDrawer(restoreFocus = false) {
    setDrawerOpen(false);
    if (restoreFocus) {
      window.requestAnimationFrame(() => mobilePeersBtnRef.current?.focus());
    }
  }

  function syncTextareaFallback() {
    const el = messageInputRef.current;
    if (!el) return;
    if (typeof CSS !== 'undefined' && CSS.supports('field-sizing', 'content')) return;
    el.style.height = '42px';
    if (!el.value) {
      el.style.overflowY = 'hidden';
      return;
    }
    const nextHeight = Math.min(el.scrollHeight, 136);
    el.style.height = `${Math.max(42, nextHeight)}px`;
    el.style.overflowY = el.scrollHeight > 136 ? 'auto' : 'hidden';
  }

  async function handleManualRefresh() {
    if (!selectedPeerId || manualRefreshing || wiped) return;
    const peerId = selectedPeerId;
    manualRefreshAbortRef.current?.abort();
    const controller = new AbortController();
    manualRefreshAbortRef.current = controller;
    setManualRefreshing(true);
    try {
      await fetchThread(peerId, threadVersionRef.current, controller.signal);
    } finally {
      if (manualRefreshAbortRef.current === controller) {
        manualRefreshAbortRef.current = null;
        setManualRefreshing(false);
      }
    }
  }

  async function handleBackup() {
    if (backupLoading || pendingBackupRequest !== null || wiped) return;
    setBackupLoading(true);
    try {
      const res = await api.requestUserBackup(session.token);
      if (res.request.status === 'pending') {
        setPendingBackupRequest(res.request);
        setBanner({
          type: 'warning',
          heading: res.alreadyPending
            ? 'Backup request already pending'
            : 'Backup request sent — waiting for approval',
          detail: `Request #${res.request.id} submitted at ${formatHms(new Date(res.request.createdAt))} · Checking status every 2s...`,
        });
      } else {
        applyBackupOutcome(res.request);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 502) {
        setBanner({
          type: 'danger',
          heading: 'Backup storage unreachable (HTTP 502)',
          detail:
            'Could not reach the Backup PC over the hotspot LAN. Check port 4000 and firewall rules.',
        });
      } else {
        handleApiFailure(err, 'Backup request failed');
      }
    } finally {
      setBackupLoading(false);
    }
  }

  async function handleSend(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (wiped || !selectedPeerId || sending) return;
    const body = draft.trim();
    if (!body) return;

    const peerId = selectedPeerId;
    setSending(true);
    setSendError(null);
    try {
      const res = await api.sendMessage(session.token, peerId, body);
      setThreads((prev) => {
        const list = prev[peerId] ?? [];
        if (list.some((m) => m.id === res.message.id)) return prev;
        return { ...prev, [peerId]: [...list, res.message] };
      });
      setLoadedThreads((prev) => ({ ...prev, [peerId]: true }));
      if (activePeerIdRef.current === peerId) {
        threadVersionRef.current += 1;
        isNearBottomRef.current = true;
        prevLastMsgIdRef.current = res.message.id;
        setLastAnimatedMsgId(res.message.id);
      }
      setDraft('');
      window.requestAnimationFrame(() => {
        syncTextareaFallback();
        if (messagesScrollRef.current && activePeerIdRef.current === peerId) {
          messagesScrollRef.current.scrollTop = messagesScrollRef.current.scrollHeight;
        }
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        handleUnauthorized(err);
      } else if (err instanceof ApiError && err.status === 503) {
        setSendError('Cloud database unavailable (HTTP 503). Wait a moment and try sending again.');
      } else if (err instanceof ApiError) {
        setSendError(err.message);
      } else {
        setSendError('Failed to send message. Check your connection and try again.');
      }
    } finally {
      setSending(false);
    }
  }

  function handleComposerKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (e.nativeEvent.isComposing || e.keyCode === 229) {
        return;
      }
      e.currentTarget.form?.requestSubmit();
    }
  }

  return (
    <div id="workspaceView" className="workspace-view">
      <div
        id="drawerBackdrop"
        className={`drawer-backdrop${drawerOpen ? ' open' : ''}`}
        aria-hidden="true"
        onClick={() => closeMobileDrawer(true)}
      />

      <aside
        id="peerSidebar"
        className={`rail${drawerOpen ? ' open' : ''}`}
        aria-label="Team peers"
      >
        <div className="rail-header">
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
          <button
            ref={drawerCloseBtnRef}
            id="drawerCloseBtn"
            type="button"
            className="drawer-close-btn"
            aria-label="Close team list"
            onClick={() => closeMobileDrawer(true)}
          >
            &times;
          </button>
        </div>

        <div className="owner-block">
          <div id="ownerUsername" className="owner-name">
            {session.user.username}
          </div>
          <div id="ownerMeta" className="owner-meta tabular">
            {session.user.email}
          </div>
          <div id="ownerNodeMeta" className="owner-meta tabular">
            #{session.user.id} · {nodeName}
          </div>
        </div>

        <div className="rail-section-label">Team</div>
        {peersLoading ? (
          <div className="rail-empty">Loading team...</div>
        ) : peersError ? (
          <div className="rail-empty">{peersError}</div>
        ) : peers.length === 0 ? (
          <div className="rail-empty">No teammates found.</div>
        ) : (
          <ul id="peerList" className="peer-list" role="list">
            {peers.map((peer) => {
              const list = wiped ? [] : threads[peer.id];
              const hasLoaded = Boolean(loadedThreads[peer.id]);
              const lastMsg = list && list.length > 0 ? list[list.length - 1] : null;
              const isSelected = selectedPeerId === peer.id;

              let previewText = 'Select to open thread';
              if (lastMsg) {
                const prefix = lastMsg.senderId === session.user.id ? 'You: ' : '';
                previewText = prefix + lastMsg.body;
              } else if (hasLoaded || wiped) {
                previewText = 'No messages yet';
              }

              return (
                <li key={peer.id}>
                  <button
                    type="button"
                    className="peer-btn"
                    aria-current={isSelected ? 'true' : undefined}
                    onClick={() => {
                      activePeerIdRef.current = peer.id;
                      threadVersionRef.current += 1;
                      manualRefreshAbortRef.current?.abort();
                      isNearBottomRef.current = true;
                      setSelectedPeerId(peer.id);
                      setLastAnimatedMsgId(null);
                      setSendError(null);
                      closeMobileDrawer(false);
                    }}
                  >
                    <span className="peer-avatar" aria-hidden="true">
                      {peer.username.slice(0, 1).toUpperCase()}
                    </span>
                    <div className="peer-info">
                      <div className="peer-top">
                        <span className="peer-name">{peer.username}</span>
                        {lastMsg ? (
                          <span className="peer-time tabular">
                            {formatHm(lastMsg.createdAt)}
                          </span>
                        ) : null}
                      </div>
                      <div className="peer-preview">{previewText}</div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </aside>

      <div id="workspaceMain" className="workspace-main" inert={drawerOpen}>
        <header className="topbar">
          <div className="topbar-left">
            <button
              ref={mobilePeersBtnRef}
              id="mobilePeersBtn"
              type="button"
              className="btn btn-secondary mobile-peers-btn"
              aria-expanded={drawerOpen}
              aria-controls="peerSidebar"
              onClick={openMobileDrawer}
            >
              Team
            </button>
            <div className="topbar-title-group">
              <h1 id="topbarTitle" className="topbar-title">
                {activePeer ? activePeer.username : 'Messages'}
              </h1>
            </div>
          </div>

          <div className="topbar-actions">
            {activePeer ? (
              <button
                id="refreshBtn"
                type="button"
                className="btn btn-secondary"
                title="Refresh messages (polls every 2s)"
                aria-label="Refresh messages"
                disabled={manualRefreshing || wiped}
                onClick={handleManualRefresh}
              >
                <svg
                  className="icon-sm"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <polyline points="23 4 23 10 17 10" />
                  <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
                </svg>
                <span className="btn-label-desktop">
                  {manualRefreshing ? 'Syncing...' : 'Refresh'}
                </span>
              </button>
            ) : null}

            <ClockSyncPopover
              nodeName={nodeName}
              dbState={dbState}
              clockAnchor={clockAnchor}
              onRefreshHealth={onRefreshHealth}
            />

            <button
              id="backupBtn"
              type="button"
              className="btn btn-secondary"
              title="Request a personal backup snapshot from the Backup Manager"
              aria-label="Backup My Data"
              disabled={backupLoading || pendingBackupRequest !== null || wiped}
              onClick={handleBackup}
            >
              <span
                id="backupSpinner"
                className="spinner"
                aria-hidden="true"
                hidden={!(backupLoading || pendingBackupRequest !== null)}
              />
              {!(backupLoading || pendingBackupRequest !== null) ? (
                <svg
                  className="icon-sm"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="17 8 12 3 7 8" />
                  <line x1="12" y1="3" x2="12" y2="15" />
                </svg>
              ) : null}
              <span id="backupBtnText">
                {backupLoading ? (
                  <>
                    Requesting<span className="btn-label-desktop"> backup</span>...
                  </>
                ) : pendingBackupRequest !== null ? (
                  <>
                    Waiting<span className="btn-label-desktop"> for approval</span>...
                  </>
                ) : (
                  <>
                    Backup <span className="btn-label-desktop">My Data</span>
                  </>
                )}
              </span>
            </button>

            <button
              id="logoutBtn"
              type="button"
              className="btn btn-ghost"
              onClick={() => onLogout()}
            >
              Log out
            </button>
          </div>
        </header>

        <main className="main-stage">
          <div id="bannerSlot" className="banner-slot" aria-live="polite">
            {banner ? (
              <div
                className={`alert alert-${banner.type}`}
                role={banner.type === 'danger' ? 'alert' : 'status'}
              >
                <div className="banner-body">
                  <div className="banner-heading">{banner.heading}</div>
                  {banner.detail ? (
                    <div className="banner-detail tabular">{banner.detail}</div>
                  ) : null}
                </div>
                <div className="banner-actions">
                  {banner.showLoginAction ? (
                    <button
                      type="button"
                      className="banner-link-btn"
                      onClick={() => onLogout(banner.detail)}
                    >
                      Return to sign in
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="banner-close"
                      aria-label="Dismiss notice"
                      onClick={() => setBanner(null)}
                    >
                      &times;
                    </button>
                  )}
                </div>
              </div>
            ) : null}
          </div>

          {!activePeer ? (
            <div id="emptyState" className="empty-state">
              <div className="empty-inner">
                <div className="empty-mark" aria-hidden="true">
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.9"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                  </svg>
                </div>
                <h2 className="empty-heading">Select a teammate</h2>
                <p className="empty-copy">
                  Pick someone from the team list to open a text thread.
                </p>
                <p className="empty-meta tabular">
                  Node {nodeName} · Polls every 2s · Neon cloud clock
                </p>
              </div>
            </div>
          ) : (
            <section id="threadView" className="thread-view" aria-label="Conversation">
              <div
                id="messagesList"
                ref={messagesScrollRef}
                className="messages-scroll"
                role="log"
                aria-live="polite"
                aria-relevant="additions"
                onScroll={handleMessagesScroll}
              >
                {wiped || (activeLoaded && activeMessages.length === 0) ? (
                  <p className="messages-empty">
                    {wiped
                      ? 'No messages available.'
                      : `No messages yet. Say hello to ${activePeer.username}.`}
                  </p>
                ) : !activeLoaded ? (
                  <p className="messages-empty">Loading messages...</p>
                ) : (
                  <>
                    <div className="day-divider">Ordered by Neon cloud clock</div>
                    {activeMessages.map((msg, i) => {
                      const prev = i > 0 ? activeMessages[i - 1] : null;
                      const next = i < activeMessages.length - 1 ? activeMessages[i + 1] : null;
                      const isOutgoing = msg.senderId === session.user.id;
                      const isGrouped = prev !== null && prev.senderId === msg.senderId;
                      const isGroupEnd = next === null || next.senderId !== msg.senderId;
                      const isNew = lastAnimatedMsgId === msg.id;

                      const rowClasses = [
                        'msg-row',
                        isOutgoing ? 'outgoing' : 'incoming',
                        isGrouped ? 'is-grouped' : '',
                        isNew ? 'is-new' : '',
                      ]
                        .filter(Boolean)
                        .join(' ');

                      return (
                        <div key={msg.id} className={rowClasses}>
                          <div
                            className="msg-bubble"
                            title={`msg #${msg.id} · ${msg.createdAt}`}
                          >
                            {msg.body}
                          </div>
                          {isGroupEnd ? (
                            <div className="msg-meta">
                              <span className="msg-sender">
                                {isOutgoing ? 'You' : activePeer.username}
                              </span>
                              <time className="tabular">
                                {formatHms(new Date(msg.createdAt))}
                              </time>
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </>
                )}
              </div>

              {sendError ? (
                <div className="composer-error">
                  <div className="alert alert-danger" role="alert">
                    <div className="banner-body">
                      <div className="banner-heading">Message not sent</div>
                      <div className="banner-detail">{sendError}</div>
                    </div>
                    <button
                      type="button"
                      className="banner-close"
                      aria-label="Dismiss send error"
                      onClick={() => setSendError(null)}
                    >
                      &times;
                    </button>
                  </div>
                </div>
              ) : null}

              <form id="composerForm" className="composer" onSubmit={handleSend}>
                <div className="composer-field">
                  <label htmlFor="messageInput" className="visually-hidden">
                    Message
                  </label>
                  <textarea
                    ref={messageInputRef}
                    id="messageInput"
                    className="composer-input"
                    rows={1}
                    maxLength={4000}
                    placeholder="Write a message..."
                    enterKeyHint="send"
                    disabled={wiped || sending}
                    value={draft}
                    onChange={(e) => {
                      setDraft(e.target.value);
                      if (sendError) setSendError(null);
                      syncTextareaFallback();
                    }}
                    onKeyDown={handleComposerKeyDown}
                  />
                  {draft.length >= 3200 ? (
                    <div id="composerCount" className="composer-count tabular">
                      {draft.length.toLocaleString()} / 4,000
                    </div>
                  ) : null}
                </div>
                <button
                  id="sendBtn"
                  type="submit"
                  className="btn btn-primary composer-send"
                  disabled={wiped || sending || !draft.trim()}
                >
                  {sending ? 'Sending...' : 'Send'}
                </button>
              </form>
            </section>
          )}
        </main>
      </div>
    </div>
  );
}

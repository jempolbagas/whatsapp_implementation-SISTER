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
  type AuthUser,
  type MessageItem,
  api,
  clearSession,
} from '../api/client.ts';
import {
  formatHm,
  formatHms,
  formatOffset,
  formatSkewChip,
  shortChecksum,
} from '../lib/format.ts';

interface BannerState {
  type: 'success' | 'danger';
  heading: string;
  detail?: string;
  showLoginAction?: boolean;
}

interface ChatPageProps {
  session: AuthSession;
  nodeName: string;
  clockSkewMs: number;
  cloudHms: string;
  localHms: string;
  onRefreshHealth: () => Promise<void>;
  onSyncCloudTime: (cloudDbTimeIso: string) => void;
  onLogout: (reason?: string) => void;
}

export function ChatPage({
  session,
  nodeName,
  clockSkewMs,
  cloudHms,
  localHms,
  onRefreshHealth,
  onSyncCloudTime,
  onLogout,
}: ChatPageProps) {
  const [peers, setPeers] = useState<AuthUser[]>([]);
  const [peersLoading, setPeersLoading] = useState(true);
  const [peersError, setPeersError] = useState<string | null>(null);
  const [selectedPeerId, setSelectedPeerId] = useState<number | null>(null);
  const [threads, setThreads] = useState<Record<number, MessageItem[]>>({});
  const [loadedThreads, setLoadedThreads] = useState<Record<number, boolean>>({});
  const [lastAnimatedMsgId, setLastAnimatedMsgId] = useState<number | null>(null);
  const [banner, setBanner] = useState<BannerState | null>(null);
  const [wiped, setWiped] = useState(false);
  const [backupLoading, setBackupLoading] = useState(false);
  const [healthChecking, setHealthChecking] = useState(false);
  const [manualRefreshing, setManualRefreshing] = useState(false);
  const [sending, setSending] = useState(false);
  const [draft, setDraft] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [clockPopoverOpen, setClockPopoverOpen] = useState(false);

  const clockPopoverRef = useRef<HTMLDivElement>(null);
  const messagesScrollRef = useRef<HTMLDivElement>(null);
  const messageInputRef = useRef<HTMLTextAreaElement>(null);
  const drawerCloseBtnRef = useRef<HTMLButtonElement>(null);
  const mobilePeersBtnRef = useRef<HTMLButtonElement>(null);
  const pollInFlightRef = useRef(false);
  const prevLastMsgIdRef = useRef<number | null>(null);
  const prevPeerIdRef = useRef<number | null>(null);

  const activePeer = peers.find((p) => p.id === selectedPeerId) ?? null;

  useEffect(() => {
    document.title = (activePeer ? `${activePeer.username} | ` : '') + 'wa-sister';
  }, [activePeer]);

  const handleUnauthorized = useCallback((err: ApiError) => {
    clearSession();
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

  const fetchThread = useCallback(
    async (peerId: number, signal?: AbortSignal, isManual = false) => {
      if (pollInFlightRef.current && !isManual) return;
      pollInFlightRef.current = true;
      try {
        const res = await api.getMessages(session.token, peerId, signal);
        if (signal?.aborted) return;
        onSyncCloudTime(res.cloudDbTime);
        setThreads((prev) => ({ ...prev, [peerId]: res.messages }));
        setLoadedThreads((prev) => ({ ...prev, [peerId]: true }));

        const latest = res.messages.length > 0 ? res.messages[res.messages.length - 1] : null;
        if (
          latest &&
          prevPeerIdRef.current === peerId &&
          prevLastMsgIdRef.current !== null &&
          latest.id !== prevLastMsgIdRef.current
        ) {
          setLastAnimatedMsgId(latest.id);
        }
        prevLastMsgIdRef.current = latest ? latest.id : null;
      } catch (err) {
        if (signal?.aborted) return;
        handleApiFailure(err, 'Failed to load messages');
      } finally {
        pollInFlightRef.current = false;
      }
    },
    [session.token, onSyncCloudTime, handleApiFailure],
  );

  // 2-second polling when a peer is active
  useEffect(() => {
    if (!selectedPeerId || wiped) return;

    const controller = new AbortController();
    prevPeerIdRef.current = selectedPeerId;
    const existing = threads[selectedPeerId];
    prevLastMsgIdRef.current =
      existing && existing.length > 0 ? existing[existing.length - 1].id : null;

    void fetchThread(selectedPeerId, controller.signal);

    const intervalId = window.setInterval(() => {
      void fetchThread(selectedPeerId, controller.signal);
    }, 2000);

    return () => {
      controller.abort();
      window.clearInterval(intervalId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedPeerId, session.token, wiped, fetchThread]);

  // Sync native/polyfilled popover toggle state for aria-expanded
  useEffect(() => {
    const el = clockPopoverRef.current;
    if (!el) return;
    const onToggle = (e: Event) => {
      const toggleEvent = e as ToggleEvent;
      setClockPopoverOpen(toggleEvent.newState === 'open');
    };
    el.addEventListener('toggle', onToggle);
    return () => el.removeEventListener('toggle', onToggle);
  }, []);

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

  // Smart auto-scroll when thread changes or new messages arrive near bottom
  const activeMessages = selectedPeerId ? threads[selectedPeerId] ?? [] : [];
  const activeLoaded = selectedPeerId ? Boolean(loadedThreads[selectedPeerId]) : false;
  const lastMsgId = activeMessages.length > 0 ? activeMessages[activeMessages.length - 1].id : null;

  useEffect(() => {
    const el = messagesScrollRef.current;
    if (!el || !selectedPeerId) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (distanceFromBottom < 80 || lastAnimatedMsgId !== null) {
      el.scrollTop = el.scrollHeight;
    }
  }, [selectedPeerId, lastMsgId, lastAnimatedMsgId]);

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
    setManualRefreshing(true);
    try {
      await fetchThread(selectedPeerId, undefined, true);
    } finally {
      setManualRefreshing(false);
    }
  }

  async function handleCheckHealth() {
    if (healthChecking) return;
    setHealthChecking(true);
    try {
      await onRefreshHealth();
    } finally {
      setHealthChecking(false);
    }
  }

  async function handleBackup() {
    if (backupLoading || wiped) return;
    setBackupLoading(true);
    try {
      const res = await api.requestUserBackup(session.token);
      setBanner({
        type: 'success',
        heading: 'Backup saved to Backup PC',
        detail: `${res.filename} · ${res.counts.messages} messages · sha256: ${shortChecksum(res.checksumSha256)}`,
      });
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

    setSending(true);
    try {
      const res = await api.sendMessage(session.token, selectedPeerId, body);
      setThreads((prev) => {
        const list = prev[selectedPeerId] ?? [];
        if (list.some((m) => m.id === res.message.id)) return prev;
        return { ...prev, [selectedPeerId]: [...list, res.message] };
      });
      setLoadedThreads((prev) => ({ ...prev, [selectedPeerId]: true }));
      prevLastMsgIdRef.current = res.message.id;
      setLastAnimatedMsgId(res.message.id);
      setDraft('');
      window.requestAnimationFrame(() => {
        syncTextareaFallback();
        if (messagesScrollRef.current) {
          messagesScrollRef.current.scrollTop = messagesScrollRef.current.scrollHeight;
        }
      });
    } catch (err) {
      handleApiFailure(err, 'Failed to send message');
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

  const skewChip = formatSkewChip(clockSkewMs);
  const clockBtnText = skewChip ? `${cloudHms} ${skewChip}` : cloudHms;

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
                      setSelectedPeerId(peer.id);
                      setLastAnimatedMsgId(null);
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

            <button
              id="clockSyncBtn"
              type="button"
              className={`btn btn-secondary clock-btn tabular${clockSkewMs !== 0 ? ' is-skewed' : ''}`}
              {...({ commandfor: 'clockPopover', command: 'toggle-popover' } as Record<
                string,
                string
              >)}
              aria-expanded={clockPopoverOpen}
              aria-controls="clockPopover"
              aria-label="Clock sync proof"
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
                <circle cx="12" cy="12" r="9" />
                <polyline points="12 7 12 12 15 14" />
              </svg>
              <span id="clockBtnLabel" className="clock-btn-text">
                {clockBtnText}
              </span>
            </button>

            <button
              id="backupBtn"
              type="button"
              className="btn btn-secondary"
              disabled={backupLoading || wiped}
              onClick={handleBackup}
            >
              <span
                id="backupSpinner"
                className="spinner"
                aria-hidden="true"
                hidden={!backupLoading}
              />
              <span id="backupBtnText">
                {backupLoading ? (
                  <>
                    Saving<span className="btn-label-desktop"> backup</span>...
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

        <div
          id="clockPopover"
          ref={clockPopoverRef}
          className="clock-popover"
          {...({ popover: 'auto' } as Record<string, string>)}
        >
          <h2 className="clock-popover-title">Clock sync proof</h2>
          <p className="clock-popover-desc">
            Neon TIMESTAMPTZ DEFAULT NOW() orders every message regardless of laptop clock drift.
          </p>
          <div className="clock-kv-list">
            <div className="clock-kv-row">
              <span className="clock-kv-key">Local node</span>
              <span id="popNodeName" className="clock-kv-val tabular">
                {nodeName}
              </span>
            </div>
            <div className="clock-kv-row">
              <span className="clock-kv-key">Cloud DB time</span>
              <span id="popCloudTime" className="clock-kv-val tabular">
                {cloudHms}
              </span>
            </div>
            <div className="clock-kv-row">
              <span className="clock-kv-key">Local node time</span>
              <span id="popLocalTime" className="clock-kv-val tabular">
                {localHms}
              </span>
            </div>
            <div className="clock-kv-row">
              <span className="clock-kv-key">Measured offset</span>
              <span
                id="popClockOffset"
                className={`clock-kv-val tabular${clockSkewMs !== 0 ? ' is-skewed' : ''}`}
              >
                {formatOffset(clockSkewMs)}
              </span>
            </div>
          </div>
          <div className="clock-popover-footer">
            <button
              id="checkHealthBtn"
              type="button"
              className="btn btn-secondary"
              disabled={healthChecking}
              onClick={handleCheckHealth}
            >
              {healthChecking ? 'Checking...' : 'Check /health'}
            </button>
          </div>
        </div>

        <main className="main-stage">
          <div id="bannerSlot" className="banner-slot" aria-live="polite">
            {banner ? (
              <div
                className={`alert ${banner.type === 'success' ? 'alert-success' : 'alert-danger'}`}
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

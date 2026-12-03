import { useEffect, useRef, useState } from 'react';
import {
  type ClockAnchor,
  computeTickedClock,
  formatHms,
  formatOffset,
  formatSkewChip,
} from '../lib/format.ts';

export type DbState = 'connecting' | 'waking' | 'connected' | 'unreachable' | 'offline';

export function useTickedClock(clockAnchor: ClockAnchor | null): {
  cloudHms: string;
  localHms: string;
} {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!clockAnchor) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [clockAnchor]);

  if (!clockAnchor) {
    return { cloudHms: '', localHms: '' };
  }

  const ticked = computeTickedClock(clockAnchor, nowMs);
  return {
    cloudHms: formatHms(ticked.cloudNow),
    localHms: formatHms(ticked.localNow),
  };
}

interface ClockSyncPopoverProps {
  nodeName: string;
  dbState: DbState;
  clockAnchor: ClockAnchor | null;
  onRefreshHealth: () => Promise<void>;
}

export function ClockSyncPopover({
  nodeName,
  dbState,
  clockAnchor,
  onRefreshHealth,
}: ClockSyncPopoverProps) {
  const [open, setOpen] = useState(false);
  const [healthChecking, setHealthChecking] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const { cloudHms, localHms } = useTickedClock(clockAnchor);

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    const onMouseDown = (e: globalThis.MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (popoverRef.current?.contains(target) || triggerRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };

    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onMouseDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onMouseDown);
    };
  }, [open]);

  async function handleCheckHealth() {
    if (healthChecking) return;
    setHealthChecking(true);
    try {
      await onRefreshHealth();
    } finally {
      setHealthChecking(false);
    }
  }

  const isUnavailable = dbState === 'unreachable' || dbState === 'offline';
  const skewMs = clockAnchor?.clockSkewMs ?? 0;
  const skewChip = formatSkewChip(skewMs);
  const isSkewed = isUnavailable || skewMs !== 0;

  let btnLabel = '--:--:--';
  let cloudDisplay = '--:--:--';
  let localDisplay = '--:--:--';
  let offsetDisplay = 'Checking...';

  if (dbState === 'waking' && !clockAnchor) {
    offsetDisplay = 'Waking Neon database...';
  } else if (dbState === 'unreachable') {
    btnLabel = 'Unavailable';
    cloudDisplay = 'Unavailable';
    localDisplay = 'Unavailable';
    offsetDisplay = 'Unreachable (503)';
  } else if (dbState === 'offline') {
    btnLabel = 'Unavailable';
    cloudDisplay = 'Unavailable';
    localDisplay = 'Unavailable';
    offsetDisplay = 'App server offline';
  } else if (clockAnchor) {
    btnLabel = skewChip ? `${cloudHms} ${skewChip}` : cloudHms;
    cloudDisplay = cloudHms;
    localDisplay = localHms;
    offsetDisplay = formatOffset(skewMs);
  }

  return (
    <>
      <button
        ref={triggerRef}
        id="clockSyncBtn"
        type="button"
        className={`btn btn-secondary clock-btn tabular${isSkewed ? ' is-skewed' : ''}`}
        aria-expanded={open}
        aria-controls="clockPopover"
        aria-label="Clock sync proof"
        onClick={() => setOpen((prev) => !prev)}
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
          {btnLabel}
        </span>
      </button>

      <div id="clockPopover" ref={popoverRef} className="clock-popover" hidden={!open}>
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
              {cloudDisplay}
            </span>
          </div>
          <div className="clock-kv-row">
            <span className="clock-kv-key">Local node time</span>
            <span id="popLocalTime" className="clock-kv-val tabular">
              {localDisplay}
            </span>
          </div>
          <div className="clock-kv-row">
            <span className="clock-kv-key">Measured offset</span>
            <span
              id="popClockOffset"
              className={`clock-kv-val tabular${isSkewed ? ' is-skewed' : ''}`}
            >
              {offsetDisplay}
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
    </>
  );
}

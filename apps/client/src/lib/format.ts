export interface ClockAnchor {
  baseCloudMs: number;
  baseLocalMs: number;
  fetchedAtMs: number;
  clockSkewMs: number;
}

export function formatHms(date: Date): string {
  return [date.getHours(), date.getMinutes(), date.getSeconds()]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
}

export function formatHm(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return [date.getHours(), date.getMinutes()]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
}

export function formatOffset(ms: number): string {
  if (ms === 0) return '0 ms (in sync)';
  const sign = ms > 0 ? '+' : '-';
  const absMs = Math.abs(ms);
  if (absMs < 1000) {
    return `${sign}${Math.round(absMs)} ms (skewed)`;
  }
  const absSec = Math.round(absMs / 1000);
  const h = Math.floor(absSec / 3600);
  const m = Math.floor((absSec % 3600) / 60);
  const s = absSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${sign}${h}h ${pad(m)}m ${pad(s)}s (skewed)`;
}

export function formatSkewChip(ms: number): string {
  if (ms === 0) return '';
  const sign = ms > 0 ? '+' : '-';
  const absMs = Math.abs(ms);
  if (absMs >= 3_600_000) {
    const hrs = Math.round(absMs / 3_600_000);
    return `(${sign}${hrs}h skew)`;
  }
  if (absMs >= 60_000) {
    const mins = Math.round(absMs / 60_000);
    return `(${sign}${mins}m skew)`;
  }
  const secs = Math.max(1, Math.round(absMs / 1000));
  return `(${sign}${secs}s skew)`;
}

export function computeTickedClock(
  anchor: ClockAnchor,
  nowMs = Date.now(),
): { cloudNow: Date; localNow: Date } {
  const elapsed = Math.max(0, nowMs - anchor.fetchedAtMs);
  return {
    cloudNow: new Date(anchor.baseCloudMs + elapsed),
    localNow: new Date(anchor.baseLocalMs + elapsed),
  };
}

export function shortChecksum(sha256: string): string {
  return sha256.slice(0, 12);
}

export function resolveEffectiveClockSkewMs(
  declaredSkewMs: number,
  localSystemTimeIso: string,
  cloudDbTimeIso: string,
): number {
  if (declaredSkewMs !== 0) return declaredSkewMs;
  const localMs = Date.parse(localSystemTimeIso);
  const cloudMs = Date.parse(cloudDbTimeIso);
  if (Number.isNaN(localMs) || Number.isNaN(cloudMs)) return 0;
  const measured = localMs - cloudMs;
  // Filter out normal Neon RTT/cold-wake jitter (~100-800 ms) since app-server reads Date.now() before querying Neon.
  return Math.abs(measured) >= 2000 ? measured : 0;
}

export function updateClockAnchorFromCloudTime(
  prev: ClockAnchor | null,
  cloudDbTimeIso: string,
  nowMs = Date.now(),
): ClockAnchor | null {
  const cloudMs = Date.parse(cloudDbTimeIso);
  if (Number.isNaN(cloudMs)) return prev;
  const skew = prev
    ? prev.clockSkewMs
    : resolveEffectiveClockSkewMs(0, new Date(nowMs).toISOString(), cloudDbTimeIso);
  return {
    baseCloudMs: cloudMs,
    baseLocalMs: prev ? cloudMs + skew : nowMs,
    fetchedAtMs: nowMs,
    clockSkewMs: skew,
  };
}

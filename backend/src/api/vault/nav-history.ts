/** Pure NAV-history math (bucketing, change, APY). All chain quantities stay bigint. */

export enum NavRange {
  ONE_DAY = '1D',
  ONE_WEEK = '1W',
  ONE_MONTH = '1M',
  THREE_MONTHS = '3M',
  ALL = 'ALL',
}

export const HOUR_MS = 3_600_000;
export const DAY_MS = 24 * HOUR_MS;
export const MAX_NAV_POINTS = 200;
export const APY_MAX_WINDOW_DAYS = 30;
export const APY_MIN_WINDOW_DAYS = 7;

/** Window length; null = everything. */
export const RANGE_WINDOW_MS: Record<NavRange, number | null> = {
  [NavRange.ONE_DAY]: DAY_MS,
  [NavRange.ONE_WEEK]: 7 * DAY_MS,
  [NavRange.ONE_MONTH]: 30 * DAY_MS,
  [NavRange.THREE_MONTHS]: 90 * DAY_MS,
  [NavRange.ALL]: null,
};

/** Base bucket per range (0 = raw samples). */
export const RANGE_BUCKET_MS: Record<NavRange, number> = {
  [NavRange.ONE_DAY]: 0,
  [NavRange.ONE_WEEK]: HOUR_MS,
  [NavRange.ONE_MONTH]: 4 * HOUR_MS,
  [NavRange.THREE_MONTHS]: DAY_MS,
  [NavRange.ALL]: DAY_MS,
};

export type NavPoint = {
  t: Date;
  navPerShare: bigint;
  totalValue: bigint | null;
};

/**
 * Bucket width in whole seconds (0 = raw). Widened when needed so the span never
 * yields more than MAX_NAV_POINTS buckets (e.g. ALL after 200+ days, or a 1D range
 * sampled faster than every 7.2 minutes).
 */
export function bucketSeconds(range: NavRange, spanMs: number): number {
  const base = RANGE_BUCKET_MS[range];
  const span = Math.max(0, spanMs);
  const minimum = span > 0 ? Math.ceil(span / MAX_NAV_POINTS) : 0;
  const bucket = Math.max(base, minimum);
  return bucket > 0 ? Math.ceil(bucket / 1000) : 0;
}

/** Last value per bucket, ascending. Mirrors the SQL DISTINCT ON used by the service. */
export function downsample(points: readonly NavPoint[], bucketSecs: number) {
  const sorted = [...points].sort((a, b) => a.t.getTime() - b.t.getTime());
  if (bucketSecs <= 0) return sorted;
  const byBucket = new Map<number, NavPoint>();
  for (const point of sorted)
    byBucket.set(Math.floor(point.t.getTime() / 1000 / bucketSecs), point);
  return [...byBucket.values()];
}

/** Integer basis points of `delta / base`, rounded half away from zero. */
export function ratioBps(delta: bigint, base: bigint): number {
  const scaled = delta * 10_000n;
  const quotient = scaled / base;
  const remainder = scaled % base;
  const roundUp = (remainder < 0n ? -remainder : remainder) * 2n >= base;
  const rounded = roundUp ? quotient + (scaled < 0n ? -1n : 1n) : quotient;
  return Number(rounded);
}

export function navChange(points: readonly NavPoint[]): {
  abs: string;
  bps: number | null;
} {
  if (points.length < 2) return { abs: '0', bps: null };
  const first = points[0].navPerShare;
  const delta = points[points.length - 1].navPerShare - first;
  return {
    abs: delta.toString(),
    bps: first > 0n ? ratioBps(delta, first) : null,
  };
}

/** d = min(30, whole days of history); null when there is less than a week. */
export function apyWindowDays(firstAt: Date, latestAt: Date): number | null {
  const days = Math.floor((latestAt.getTime() - firstAt.getTime()) / DAY_MS);
  const window = Math.min(APY_MAX_WINDOW_DAYS, days);
  return window >= APY_MIN_WINDOW_DAYS ? window : null;
}

/** APY = (now / base)^(365/d) − 1, in integer bps; null on invalid input/overflow. */
export function annualizedBps(
  now: bigint,
  base: bigint,
  days: number,
): number | null {
  if (now <= 0n || base <= 0n || !(days > 0)) return null;
  // 12 fractional digits keep the float ratio exact enough for bps output.
  const ratio = Number((now * 1_000_000_000_000n) / base) / 1e12;
  const apy = Math.pow(ratio, 365 / days) - 1;
  const bps = Math.round(apy * 10_000);
  return Number.isSafeInteger(bps) ? bps : null;
}

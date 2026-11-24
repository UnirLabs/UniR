/** NAV/share time series helpers. Exact bigint math; `Number` conversion only for plotting. */
export type NavSample = { t: number; nav: bigint };

const UNIT = 10_000_000;

/** Appends the live NAV as the newest point so the chart and header tick with polling. */
export function withLivePoint(points: NavSample[], live?: NavSample | null): NavSample[] {
  if (!live || live.nav <= 0n) return points;
  const last = points[points.length - 1];
  if (last && live.t <= last.t) return points;
  return [...points, live];
}

export function navChange(first: bigint, last: bigint): { abs: bigint; bps: number | null } {
  const abs = last - first;
  if (first <= 0n) return { abs, bps: null };
  const bps = Number((abs * 10_000n) / first);
  return { abs, bps: Number.isSafeInteger(bps) ? bps : null };
}

/** Plot value in whole units (7-decimal base units → float). Display uses the bigint instead. */
export const plotValue = (value: bigint): number => Number(value) / UNIT;

export type Trend = "up" | "down" | "flat";
export const trendOf = (abs: bigint): Trend => (abs > 0n ? "up" : abs < 0n ? "down" : "flat");

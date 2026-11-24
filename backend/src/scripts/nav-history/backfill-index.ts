/**
 * Pure math for the NAV backfill: hourly grid, carry-forward Yahoo closes, the
 * reserve-weighted basket index and seam anchoring. Prices and NAV stay bigint.
 */
import { decimalToFixedInt } from '@/libs/market-price/market-price.service';

export const HOUR_MS = 3_600_000;
/** Fixed-point scale of the dimensionless index (1.0 = INDEX_SCALE). */
export const INDEX_SCALE = 10n ** 18n;
export const DEFAULT_RESERVE_BPS = 1000;
/** Yahoo 1h bars are stamped at the bar open; a close is known one hour later. */
export const BAR_MS = HOUR_MS;

export type PriceBar = { closeAt: number; price: bigint };
export type PriceSeries = { code: string; weightBps: number; bars: PriceBar[] };

/** `start` (inception) followed by every whole UTC hour strictly before `end`. */
export function hourlyGrid(start: Date, end: Date): Date[] {
  const from = start.getTime();
  const to = end.getTime();
  if (!(from < to)) return [];
  const grid = [new Date(from)];
  for (
    let t = Math.floor(from / HOUR_MS) * HOUR_MS + HOUR_MS;
    t < to;
    t += HOUR_MS
  )
    grid.push(new Date(t));
  return grid;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Parses `/v8/finance/chart/{sym}?interval=1h` into ascending (closeAt, price) bars. */
export function parseYahooHourly(payload: unknown, code: string): PriceBar[] {
  const chart = isRecord(payload) ? payload.chart : undefined;
  if (!isRecord(chart) || (chart.error !== null && chart.error !== undefined))
    throw new Error(`Yahoo chart error for ${code}.`);
  const result = Array.isArray(chart.result) ? chart.result[0] : undefined;
  if (!isRecord(result) || !isRecord(result.meta))
    throw new Error(`Yahoo chart result missing for ${code}.`);
  const symbol = result.meta.symbol;
  if (typeof symbol === 'string' && symbol.toUpperCase() !== code.toUpperCase())
    throw new Error(`Yahoo chart symbol mismatch for ${code}.`);
  const timestamps = result.timestamp;
  const quote =
    isRecord(result.indicators) && Array.isArray(result.indicators.quote)
      ? result.indicators.quote[0]
      : undefined;
  const closes = isRecord(quote) ? quote.close : undefined;
  if (!Array.isArray(timestamps) || !Array.isArray(closes))
    throw new Error(`Yahoo hourly bars missing for ${code}.`);
  const bars: PriceBar[] = [];
  timestamps.forEach((ts, i) => {
    const close = closes[i];
    if (
      typeof ts !== 'number' ||
      !Number.isSafeInteger(ts) ||
      typeof close !== 'number' ||
      !Number.isFinite(close) ||
      close <= 0
    )
      return; // null closes (halts/gaps) are carried forward.
    bars.push({ closeAt: ts * 1000 + BAR_MS, price: decimalToFixedInt(close) });
  });
  if (bars.length === 0) throw new Error(`Yahoo returned no bars for ${code}.`);
  return bars.sort((a, b) => a.closeAt - b.closeAt);
}

/**
 * Last known close at each grid time (weekends/after-hours stay flat). Before the
 * first bar, the first close is used so the series starts flat instead of empty.
 */
export function carryForward(bars: readonly PriceBar[], grid: readonly Date[]) {
  if (bars.length === 0)
    throw new Error('Cannot carry forward an empty series.');
  const prices: bigint[] = [];
  let i = 0;
  let current = bars[0].price;
  for (const t of grid) {
    while (i < bars.length && bars[i].closeAt <= t.getTime()) {
      current = bars[i].price;
      i++;
    }
    prices.push(current);
  }
  return prices;
}

/**
 * index(t) = reserve + (1 − reserve) × Σ wᵢ·Pᵢ(t)/Pᵢ(t₀), in INDEX_SCALE fixed point.
 * `aligned[i][k]` is series i's price at grid point k; weights must sum to 10 000 bps.
 */
export function basketIndex(
  aligned: readonly { weightBps: number; prices: readonly bigint[] }[],
  reserveBps = DEFAULT_RESERVE_BPS,
): bigint[] {
  if (aligned.length === 0) throw new Error('Basket has no constituents.');
  const total = aligned.reduce((sum, s) => sum + s.weightBps, 0);
  if (total !== 10_000)
    throw new Error('Basket weights must sum to 10000 bps.');
  if (!Number.isInteger(reserveBps) || reserveBps < 0 || reserveBps > 10_000)
    throw new Error('Invalid reserve bps.');
  const length = aligned[0].prices.length;
  if (aligned.some((s) => s.prices.length !== length || s.prices[0] <= 0n))
    throw new Error('Misaligned or non-positive price series.');
  const reserve = (INDEX_SCALE * BigInt(reserveBps)) / 10_000n;
  const equity = BigInt(10_000 - reserveBps);
  return Array.from({ length }, (_, k) =>
    aligned.reduce(
      (sum, s) =>
        sum +
        (INDEX_SCALE * equity * BigInt(s.weightBps) * s.prices[k]) /
          (100_000_000n * s.prices[0]),
      reserve,
    ),
  );
}

/** nav(t) = anchor × index(t) / index(last), rounded: the last point equals `anchor`. */
export function anchorToSeam(
  index: readonly bigint[],
  anchor: bigint,
): bigint[] {
  if (index.length === 0) return [];
  const last = index[index.length - 1];
  if (last <= 0n || anchor <= 0n) throw new Error('Invalid seam anchor.');
  return index.map((value) => (anchor * value * 2n + last) / (2n * last));
}

/** Deterministic 32-bit PRNG (mulberry32). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

export function seedFrom(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++)
    h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** US regular-session approximation in UTC (Mon–Fri 14:00–21:00). */
export function isMarketHour(t: Date): boolean {
  const day = t.getUTCDay();
  const hour = t.getUTCHours();
  return day >= 1 && day <= 5 && hour >= 14 && hour < 21;
}
export const MARKET_HOURS_PER_DAY = 7;

/**
 * Fallback when Yahoo is unavailable: one synthetic basket price, a seeded geometric
 * random walk with σ≈`dailyVol` per trading day that only moves during market hours.
 */
export function randomWalkPrices(
  grid: readonly Date[],
  seed: number,
  dailyVol = 0.015,
): bigint[] {
  const random = mulberry32(seed);
  const sigma = dailyVol / Math.sqrt(MARKET_HOURS_PER_DAY);
  let level = 1;
  return grid.map((t, k) => {
    if (k > 0 && isMarketHour(t)) {
      const u1 = Math.max(random(), Number.EPSILON);
      const u2 = random();
      const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
      level *= Math.exp(sigma * z - (sigma * sigma) / 2);
    }
    return BigInt(Math.max(1, Math.round(level * 1e12)));
  });
}

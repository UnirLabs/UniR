import { FEEDS } from '@/libs/soroban/lazer-payload';

export const PRICE_EXPONENT = -5;
export const FALLBACK_FIXED_PRICE = 10_000_000n; // $100.00000 at exponent -5
export const DEFAULT_PRICE_TTL_MS = 60_000;
const MAX_FAILURE_COOLDOWN_MS = 15_000;
const MAX_I64 = (1n << 63n) - 1n;

export type MockPriceSource = 'yahoo' | 'fixed';
export type SnapshotSource = MockPriceSource | 'fallback';

export type FeedDescriptor = {
  readonly code: string;
  readonly feedId: number;
};

export type MarketQuote = {
  readonly code: string;
  readonly feedId: number;
  readonly price: bigint;
  readonly exponent: number;
  readonly quotedAt: string;
};

export type PriceFeedSnapshot = MarketQuote & {
  readonly stale: boolean;
};

export type PriceSnapshot = {
  readonly source: SnapshotSource;
  readonly fetchedAt: string;
  readonly feeds: readonly PriceFeedSnapshot[];
};

export interface MarketPriceProvider {
  readonly source: MockPriceSource;
  fetchQuotes(feeds: readonly FeedDescriptor[]): Promise<MarketQuote[]>;
}

/**
 * Exact decimal string/number -> fixed-point i64 bigint conversion at `exponent` (default -5).
 * Avoids floating-point multiplication drift (e.g. 165.05 * 1e5).
 */
export function decimalToFixedInt(
  value: number | string,
  exponent = PRICE_EXPONENT,
): bigint {
  if (!Number.isInteger(exponent) || exponent < -18 || exponent > 18) {
    throw new RangeError('Exponent outside supported range.');
  }
  let raw: string;
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value <= 0) {
      throw new RangeError('Price must be a finite positive number.');
    }
    raw = String(value);
  } else if (typeof value === 'string') {
    raw = value.trim();
  } else {
    throw new TypeError('Price must be a number or decimal string.');
  }

  const match = /^(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(raw);
  if (!match) {
    throw new RangeError('Price is not a valid positive decimal.');
  }

  const intPart = match[1];
  const fracPart = match[2] ?? '';
  const sciExp = match[3] ? Number(match[3]) : 0;
  if (!Number.isSafeInteger(sciExp) || sciExp < -100 || sciExp > 100) {
    throw new RangeError('Price scientific exponent out of range.');
  }

  const digits = BigInt(intPart + fracPart);
  if (digits <= 0n) {
    throw new RangeError('Price must be positive.');
  }

  const shift = sciExp - fracPart.length - exponent;
  let scaled: bigint;
  if (shift >= 0) {
    if (shift > 36) {
      throw new RangeError('Price exceeds i64 range.');
    }
    scaled = digits * 10n ** BigInt(shift);
  } else {
    const absShift = -shift;
    if (absShift > 100) {
      scaled = 0n;
    } else {
      const divisor = 10n ** BigInt(absShift);
      const quotient = digits / divisor;
      const remainder = digits % divisor;
      scaled = remainder * 2n >= divisor ? quotient + 1n : quotient;
    }
  }

  if (scaled <= 0n || scaled > MAX_I64) {
    throw new RangeError('Scaled price outside positive i64 range.');
  }
  return scaled;
}

export type MarketPriceServiceOptions = {
  provider: MarketPriceProvider;
  feeds?: readonly FeedDescriptor[];
  ttlMs?: number;
  failureCooldownMs?: number;
  now?: () => number;
  onError?: (message: string) => void;
};

export class MarketPriceService {
  private readonly provider: MarketPriceProvider;
  private readonly feeds: readonly FeedDescriptor[];
  private readonly ttlMs: number;
  private readonly failureCooldownMs: number;
  private readonly now: () => number;
  private readonly onError?: (message: string) => void;

  private lastKnown: PriceSnapshot | null = null;
  private cached: PriceSnapshot | null = null;
  private expiresAt = 0;
  private inFlight: Promise<PriceSnapshot> | null = null;

  constructor(options: MarketPriceServiceOptions) {
    this.provider = options.provider;
    this.feeds = options.feeds ?? FEEDS;
    this.ttlMs = options.ttlMs ?? DEFAULT_PRICE_TTL_MS;
    this.failureCooldownMs =
      options.failureCooldownMs ??
      Math.min(this.ttlMs, MAX_FAILURE_COOLDOWN_MS);
    this.now = options.now ?? Date.now;
    this.onError = options.onError;
  }

  async get(): Promise<PriceSnapshot> {
    const current = this.now();
    if (this.cached && current < this.expiresAt) {
      return this.cached;
    }
    if (!this.inFlight) {
      this.inFlight = this.refresh().finally(() => {
        this.inFlight = null;
      });
    }
    return this.inFlight;
  }

  private async refresh(): Promise<PriceSnapshot> {
    try {
      const quotes = await this.provider.fetchQuotes(this.feeds);
      const snapshot = this.validateQuotes(quotes);
      this.lastKnown = snapshot;
      this.cached = snapshot;
      this.expiresAt = this.now() + this.ttlMs;
      return snapshot;
    } catch (error) {
      const reason =
        error instanceof Error ? error.message : 'Unknown quote provider error';
      this.onError?.(
        `Mock price refresh failed (${this.provider.source}): ${reason}`,
      );
      const fallback = this.lastKnown
        ? this.markStale(this.lastKnown)
        : this.buildFallback();
      this.cached = fallback;
      this.expiresAt = this.now() + this.failureCooldownMs;
      return fallback;
    }
  }

  private validateQuotes(quotes: readonly MarketQuote[]): PriceSnapshot {
    if (quotes.length !== this.feeds.length) {
      throw new Error('Quote count does not match configured feeds.');
    }
    const byId = new Map<number, MarketQuote>();
    for (const quote of quotes) {
      if (byId.has(quote.feedId)) {
        throw new Error('Duplicate feed in provider quotes.');
      }
      if (quote.price <= 0n || quote.price > MAX_I64) {
        throw new Error('Provider returned out-of-range price.');
      }
      if (
        !Number.isInteger(quote.exponent) ||
        quote.exponent < -18 ||
        quote.exponent > 18
      ) {
        throw new Error('Provider returned invalid exponent.');
      }
      byId.set(quote.feedId, quote);
    }
    const ordered: PriceFeedSnapshot[] = this.feeds.map((feed) => {
      const quote = byId.get(feed.feedId);
      if (!quote || quote.code !== feed.code) {
        throw new Error(`Missing quote for feed ${feed.code}.`);
      }
      return {
        code: feed.code,
        feedId: feed.feedId,
        price: quote.price,
        exponent: quote.exponent,
        quotedAt: quote.quotedAt,
        stale: false,
      };
    });
    return {
      source: this.provider.source,
      fetchedAt: new Date(this.now()).toISOString(),
      feeds: ordered,
    };
  }

  private markStale(snapshot: PriceSnapshot): PriceSnapshot {
    return {
      source: snapshot.source,
      fetchedAt: snapshot.fetchedAt,
      feeds: snapshot.feeds.map((feed) => ({ ...feed, stale: true })),
    };
  }

  private buildFallback(): PriceSnapshot {
    const nowIso = new Date(this.now()).toISOString();
    return {
      source: 'fallback',
      fetchedAt: nowIso,
      feeds: this.feeds.map((feed) => ({
        code: feed.code,
        feedId: feed.feedId,
        price: FALLBACK_FIXED_PRICE,
        exponent: PRICE_EXPONENT,
        quotedAt: nowIso,
        stale: true,
      })),
    };
  }
}

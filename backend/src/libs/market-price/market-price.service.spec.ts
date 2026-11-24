import { FEEDS } from '@/libs/soroban/lazer-payload';

import { FixedPriceProvider } from './fixed-price.provider';
import {
  FALLBACK_FIXED_PRICE,
  MarketPriceService,
  PRICE_EXPONENT,
  decimalToFixedInt,
  type FeedDescriptor,
  type MarketPriceProvider,
  type MarketQuote,
} from './market-price.service';

function makeQuotes(
  prices: Record<string, bigint>,
  quotedAt = '2026-11-24T20:00:00.000Z',
): MarketQuote[] {
  return FEEDS.map((feed) => ({
    code: feed.code,
    feedId: feed.feedId,
    price: prices[feed.code],
    exponent: PRICE_EXPONENT,
    quotedAt,
  }));
}

describe('decimalToFixedInt', () => {
  it('converts positive numbers and decimal strings exactly without float drift', () => {
    expect(decimalToFixedInt(100)).toBe(10_000_000n);
    expect(decimalToFixedInt(349.08)).toBe(34_908_000n);
    expect(decimalToFixedInt(165.05)).toBe(16_505_000n);
    expect(decimalToFixedInt(385.46)).toBe(38_546_000n);
    expect(decimalToFixedInt(722.29)).toBe(72_229_000n);
    expect(decimalToFixedInt('165.05')).toBe(16_505_000n);
    expect(decimalToFixedInt('0.00001')).toBe(1n);
    expect(decimalToFixedInt('1.234565')).toBe(123_457n); // half-up rounding
    expect(decimalToFixedInt('1.234564')).toBe(123_456n);
    expect(decimalToFixedInt('1.5e2')).toBe(15_000_000n);
    expect(decimalToFixedInt('1.5e-2')).toBe(1_500n);
  });

  it.each([
    0,
    -1,
    -349.08,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    '',
    '0',
    '-10.5',
    'abc',
    '0.000001',
    '1000000000000000',
  ])('rejects invalid or out-of-range price %p', (bad) => {
    expect(() => decimalToFixedInt(bad as any)).toThrow();
  });
});

describe('MarketPriceService', () => {
  const samplePrices = {
    AAPL: 34_908_000n,
    NVDA: 16_505_000n,
    TSLA: 38_546_000n,
    SPY: 72_229_000n,
  };

  it('caches quotes within TTL and refreshes after expiry', async () => {
    let clock = 1_700_000_000_000;
    const fetchQuotes = jest
      .fn<Promise<MarketQuote[]>, [readonly FeedDescriptor[]]>()
      .mockResolvedValueOnce(makeQuotes(samplePrices))
      .mockResolvedValueOnce(
        makeQuotes({ ...samplePrices, AAPL: 35_000_000n }),
      );
    const provider: MarketPriceProvider = { source: 'yahoo', fetchQuotes };
    const service = new MarketPriceService({
      provider,
      ttlMs: 60_000,
      now: () => clock,
    });

    const first = await service.get();
    expect(first.source).toBe('yahoo');
    expect(first.feeds.every((f) => f.stale === false)).toBe(true);
    expect(first.feeds[0].price).toBe(34_908_000n);

    clock += 59_999;
    const cached = await service.get();
    expect(cached).toBe(first);
    expect(fetchQuotes).toHaveBeenCalledTimes(1);

    clock += 1;
    const refreshed = await service.get();
    expect(fetchQuotes).toHaveBeenCalledTimes(2);
    expect(refreshed.feeds[0].price).toBe(35_000_000n);
    expect(refreshed.feeds[0].stale).toBe(false);
  });

  it('deduplicates concurrent refreshes with single-flight', async () => {
    let resolveFetch!: (quotes: MarketQuote[]) => void;
    const fetchQuotes = jest.fn(
      () =>
        new Promise<MarketQuote[]>((resolve) => {
          resolveFetch = resolve;
        }),
    );
    const service = new MarketPriceService({
      provider: { source: 'yahoo', fetchQuotes },
      ttlMs: 60_000,
    });

    const p1 = service.get();
    const p2 = service.get();
    const p3 = service.get();
    expect(fetchQuotes).toHaveBeenCalledTimes(1);

    resolveFetch(makeQuotes(samplePrices));
    const [r1, r2, r3] = await Promise.all([p1, p2, p3]);
    expect(r1).toBe(r2);
    expect(r2).toBe(r3);
  });

  it('serves stale last-known prices on refresh failure and recovers on next success', async () => {
    let clock = 1_700_000_000_000;
    const onError = jest.fn();
    const fetchQuotes = jest
      .fn<Promise<MarketQuote[]>, [readonly FeedDescriptor[]]>()
      .mockResolvedValueOnce(makeQuotes(samplePrices))
      .mockRejectedValueOnce(new Error('HTTP 429'))
      .mockResolvedValueOnce(makeQuotes({ ...samplePrices, SPY: 72_500_000n }));
    const service = new MarketPriceService({
      provider: { source: 'yahoo', fetchQuotes },
      ttlMs: 60_000,
      failureCooldownMs: 10_000,
      now: () => clock,
      onError,
    });

    const initial = await service.get();
    expect(initial.source).toBe('yahoo');
    expect(initial.feeds.every((f) => !f.stale)).toBe(true);

    clock += 60_000;
    const degraded = await service.get();
    expect(degraded.source).toBe('yahoo');
    expect(degraded.fetchedAt).toBe(initial.fetchedAt);
    expect(degraded.feeds.map((f) => f.price)).toEqual(
      initial.feeds.map((f) => f.price),
    );
    expect(degraded.feeds.every((f) => f.stale)).toBe(true);
    expect(onError).toHaveBeenCalledTimes(1);

    // Within failure cooldown, does not hammer the provider.
    clock += 5_000;
    await service.get();
    expect(fetchQuotes).toHaveBeenCalledTimes(2);

    // After cooldown, refreshes and clears stale flag.
    clock += 5_000;
    const recovered = await service.get();
    expect(fetchQuotes).toHaveBeenCalledTimes(3);
    expect(recovered.source).toBe('yahoo');
    expect(recovered.feeds.every((f) => !f.stale)).toBe(true);
    expect(recovered.feeds.find((f) => f.code === 'SPY')?.price).toBe(
      72_500_000n,
    );
  });

  it('falls back to $100 with source="fallback" on cold-start failure', async () => {
    const onError = jest.fn();
    const service = new MarketPriceService({
      provider: {
        source: 'yahoo',
        fetchQuotes: jest.fn().mockRejectedValue(new Error('network down')),
      },
      onError,
    });

    const snapshot = await service.get();
    expect(snapshot.source).toBe('fallback');
    expect(snapshot.feeds).toHaveLength(FEEDS.length);
    expect(
      snapshot.feeds.every(
        (f) =>
          f.price === FALLBACK_FIXED_PRICE &&
          f.exponent === PRICE_EXPONENT &&
          f.stale === true,
      ),
    ).toBe(true);
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it('rejects incomplete or invalid provider quote payloads and falls back safely', async () => {
    const service = new MarketPriceService({
      provider: {
        source: 'yahoo',
        fetchQuotes: jest
          .fn()
          .mockResolvedValue(makeQuotes(samplePrices).slice(0, 3)),
      },
    });

    const snapshot = await service.get();
    expect(snapshot.source).toBe('fallback');
    expect(snapshot.feeds.every((f) => f.price === FALLBACK_FIXED_PRICE)).toBe(
      true,
    );
  });

  it('supports FixedPriceProvider with $100 and source="fixed"', async () => {
    const clock = 1_700_000_000_000;
    const service = new MarketPriceService({
      provider: new FixedPriceProvider(() => clock),
      now: () => clock,
    });

    const snapshot = await service.get();
    expect(snapshot.source).toBe('fixed');
    expect(
      snapshot.feeds.every(
        (f) =>
          f.price === FALLBACK_FIXED_PRICE &&
          f.exponent === PRICE_EXPONENT &&
          f.stale === false,
      ),
    ).toBe(true);
  });
});

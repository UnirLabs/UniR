import {
  anchorToSeam,
  basketIndex,
  carryForward,
  HOUR_MS,
  hourlyGrid,
  INDEX_SCALE,
  isMarketHour,
  parseYahooHourly,
  randomWalkPrices,
  seedFrom,
} from './backfill-index';
import { buildBackfill, parseArgs } from './backfill-nav';

const T0 = Date.UTC(2026, 9, 31, 16, 36, 11, 706); // deployment createdAt (Sat)

function yahoo(code: string, bars: [number, number | null][]) {
  return {
    chart: {
      error: null,
      result: [
        {
          meta: { symbol: code, currency: 'USD' },
          timestamp: bars.map(([ms]) => Math.floor(ms / 1000)),
          indicators: { quote: [{ close: bars.map(([, close]) => close) }] },
        },
      ],
    },
  };
}

describe('hourlyGrid', () => {
  it('starts at inception, then whole UTC hours strictly before the end', () => {
    const grid = hourlyGrid(new Date(T0), new Date(T0 + 3 * HOUR_MS));
    expect(grid.map((d) => d.toISOString())).toEqual([
      '2026-10-31T16:36:11.706Z',
      '2026-10-31T17:00:00.000Z',
      '2026-10-31T18:00:00.000Z',
      '2026-10-31T19:00:00.000Z',
    ]);
    expect(hourlyGrid(new Date(T0), new Date(T0))).toEqual([]);
  });
});

describe('Yahoo hourly parsing and carry-forward', () => {
  it('drops null closes and stamps bars at their close time', () => {
    const bars = parseYahooHourly(
      yahoo('AAPL', [
        [T0 + HOUR_MS, null],
        [T0, 100],
        [T0 + 2 * HOUR_MS, 101.5],
      ]),
      'AAPL',
    );
    expect(bars).toEqual([
      { closeAt: Math.floor(T0 / 1000) * 1000 + HOUR_MS, price: 10_000_000n },
      {
        closeAt: Math.floor((T0 + 2 * HOUR_MS) / 1000) * 1000 + HOUR_MS,
        price: 10_150_000n,
      },
    ]);
    expect(() => parseYahooHourly(yahoo('TSLA', [[T0, 1]]), 'AAPL')).toThrow(
      'mismatch',
    );
    expect(() => parseYahooHourly({ chart: { error: 'x' } }, 'AAPL')).toThrow();
  });

  it('carries the last close through missing hours and back-fills the start', () => {
    const bars = [
      { closeAt: T0 + HOUR_MS, price: 10n },
      { closeAt: T0 + 4 * HOUR_MS, price: 12n },
    ];
    const grid = [0, 1, 2, 3, 4, 5].map((h) => new Date(T0 + h * HOUR_MS));
    expect(carryForward(bars, grid)).toEqual([10n, 10n, 10n, 10n, 12n, 12n]);
  });
});

describe('basketIndex', () => {
  it('is 10% reserve + 90% weighted relative performance, 1.0 at t0', () => {
    const index = basketIndex([
      { weightBps: 2500, prices: [100n, 110n] }, // +10%
      { weightBps: 2500, prices: [200n, 200n] },
      { weightBps: 2500, prices: [50n, 45n] }, // −10%
      { weightBps: 2500, prices: [10n, 12n] }, // +20%
    ]);
    expect(index[0]).toBe(INDEX_SCALE);
    // 0.1 + 0.9 × (1.1 + 1 + 0.9 + 1.2) / 4 = 1.045
    expect(index[1]).toBe((INDEX_SCALE * 1045n) / 1000n);
  });

  it('dampens moves by the reserve and rejects bad weights', () => {
    const [, doubled] = basketIndex([{ weightBps: 10_000, prices: [1n, 2n] }]);
    expect(doubled).toBe((INDEX_SCALE * 19n) / 10n);
    expect(() => basketIndex([{ weightBps: 5000, prices: [1n, 1n] }])).toThrow(
      '10000',
    );
    expect(() =>
      basketIndex([{ weightBps: 10_000, prices: [0n, 1n] }]),
    ).toThrow();
  });
});

describe('anchorToSeam', () => {
  it('scales so the last point equals the first live NAV/share exactly', () => {
    const index = [INDEX_SCALE, (INDEX_SCALE * 1045n) / 1000n];
    const nav = anchorToSeam(index, 16_228_350_729n);
    expect(nav[1]).toBe(16_228_350_729n);
    expect(nav[0]).toBe(15_529_522_229n); // 16228350729 / 1.045, rounded
  });
});

describe('random walk fallback', () => {
  it('is deterministic per seed and flat outside market hours', () => {
    const grid = hourlyGrid(new Date(T0), new Date(T0 + 7 * 24 * HOUR_MS));
    const a = randomWalkPrices(grid, seedFrom('CVAULT'));
    const b = randomWalkPrices(grid, seedFrom('CVAULT'));
    expect(a).toEqual(b);
    expect(randomWalkPrices(grid, seedFrom('OTHER'))).not.toEqual(a);
    grid.forEach((t, k) => {
      if (k > 0 && !isMarketHour(t)) expect(a[k]).toBe(a[k - 1]);
    });
    // Moves happen on trading hours (Mon 2026-11-02 14:00Z onward).
    expect(new Set(a).size).toBeGreaterThan(10);
  });
});

describe('buildBackfill', () => {
  const feeds = ['AAPL', 'NVDA', 'TSLA', 'SPY'].map((code) => ({
    code,
    weightBps: 2500,
  }));
  const start = new Date(T0);
  const end = new Date(T0 + 48 * HOUR_MS);

  it('shapes from Yahoo hourly closes and anchors the seam', async () => {
    const fetchImpl = jest.fn(async (url: string) => {
      const code = /chart\/([A-Z]+)\?/.exec(url)![1];
      expect(url).toContain('interval=1h&range=3mo');
      return {
        ok: true,
        json: async () =>
          yahoo(code, [
            [T0 - 10 * HOUR_MS, 100],
            [T0 + 20 * HOUR_MS, code === 'NVDA' ? 120 : 100],
          ]),
      } as Response;
    });
    const plan = await buildBackfill({
      start,
      end,
      anchor: 10_450_000n,
      feeds,
      seed: 1,
      fetchImpl: fetchImpl as any,
    });
    expect(plan.source).toBe('yahoo-hourly');
    expect(fetchImpl).toHaveBeenCalledTimes(4);
    expect(plan.points).toHaveLength(49); // inception + 48 whole hours
    expect(plan.points.at(-1)!.navPerShare).toBe(10_450_000n);
    // NVDA +20% at 25% weight × 90% equity => index 1.045 => t0 NAV = 1.0.
    expect(plan.points[0].navPerShare).toBe(10_000_000n);
  });

  it('falls back to a seeded random walk when Yahoo fails', async () => {
    const plan = await buildBackfill({
      start,
      end,
      anchor: 10_000_000n,
      feeds,
      seed: 7,
      fetchImpl: (async () => ({ ok: false, status: 429 })) as any,
    });
    expect(plan.source).toBe('random-walk');
    expect(plan.fallbackReason).toContain('HTTP 429');
    expect(plan.points.at(-1)!.navPerShare).toBe(10_000_000n);
  });

  it('returns no points for an empty window', async () => {
    const plan = await buildBackfill({
      start,
      end: start,
      anchor: 1n,
      feeds,
      seed: 1,
    });
    expect(plan.points).toEqual([]);
  });
});

describe('parseArgs', () => {
  it('defaults to dry-run and rejects unknown or conflicting flags', () => {
    expect(parseArgs([])).toEqual({ apply: false, help: false });
    expect(parseArgs(['--apply'])).toEqual({ apply: true, help: false });
    expect(() => parseArgs(['--apply=true'])).toThrow('Unknown');
    expect(() => parseArgs(['--apply', '--dry-run'])).toThrow('either');
  });
});

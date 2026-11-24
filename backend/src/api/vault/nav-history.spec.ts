import {
  annualizedBps,
  apyWindowDays,
  bucketSeconds,
  DAY_MS,
  downsample,
  HOUR_MS,
  MAX_NAV_POINTS,
  navChange,
  NavRange,
  RANGE_WINDOW_MS,
  ratioBps,
  type NavPoint,
} from './nav-history';

const at = (ms: number) => new Date(Date.UTC(2026, 10, 1) + ms);
const point = (ms: number, nav: bigint): NavPoint => ({
  t: at(ms),
  navPerShare: nav,
  totalValue: null,
});

describe('nav-history bucketing', () => {
  it('uses the documented buckets per range (1D raw, 1W 1h, 1M 4h, 3M/ALL 1d)', () => {
    const span = (r: NavRange) => RANGE_WINDOW_MS[r] ?? 30 * DAY_MS;
    // 1D raw for 10-minute samples: the 432 s cap never merges two samples.
    expect(bucketSeconds(NavRange.ONE_DAY, span(NavRange.ONE_DAY))).toBe(432);
    expect(bucketSeconds(NavRange.ONE_WEEK, span(NavRange.ONE_WEEK))).toBe(
      3600,
    );
    expect(bucketSeconds(NavRange.ONE_MONTH, span(NavRange.ONE_MONTH))).toBe(
      4 * 3600,
    );
    expect(
      bucketSeconds(NavRange.THREE_MONTHS, span(NavRange.THREE_MONTHS)),
    ).toBe(86_400);
    expect(bucketSeconds(NavRange.ALL, 30 * DAY_MS)).toBe(86_400);
    expect(bucketSeconds(NavRange.ONE_DAY, 0)).toBe(0);
  });

  it('widens ALL buckets so long histories stay at or below MAX_NAV_POINTS', () => {
    const span = 500 * DAY_MS;
    const bucket = bucketSeconds(NavRange.ALL, span);
    expect(bucket).toBeGreaterThan(86_400);
    expect(Math.ceil(span / 1000 / bucket)).toBeLessThanOrEqual(MAX_NAV_POINTS);
  });

  it('keeps the last value per bucket in ascending order', () => {
    const points = [
      point(2 * HOUR_MS + 10, 30n),
      point(10, 10n),
      point(HOUR_MS - 1, 11n),
      point(HOUR_MS, 20n),
    ];
    expect(downsample(points, 3600).map((p) => p.navPerShare)).toEqual([
      11n,
      20n,
      30n,
    ]);
    expect(downsample(points, 0)).toHaveLength(4);
  });
});

describe('nav-history change', () => {
  it('returns "0"/null with fewer than two points', () => {
    expect(navChange([])).toEqual({ abs: '0', bps: null });
    expect(navChange([point(0, 10n)])).toEqual({ abs: '0', bps: null });
  });

  it('returns signed abs and rounded bps', () => {
    expect(
      navChange([point(0, 16_228_350_729n), point(1, 16_105_000_000n)]),
    ).toEqual({ abs: '-123350729', bps: -76 });
    expect(navChange([point(0, 10_000n), point(1, 10_215n)])).toEqual({
      abs: '215',
      bps: 215,
    });
    expect(navChange([point(0, 0n), point(1, 5n)]).bps).toBeNull();
  });

  it('rounds half away from zero', () => {
    expect(ratioBps(1n, 20_000n)).toBe(1); // 0.5 bps
    expect(ratioBps(-1n, 20_000n)).toBe(-1);
    expect(ratioBps(1n, 30_000n)).toBe(0); // 0.33 bps
  });
});

describe('nav-history APY', () => {
  it('uses min(30, whole days) and null below a week', () => {
    expect(apyWindowDays(at(0), at(6.9 * DAY_MS))).toBeNull();
    expect(apyWindowDays(at(0), at(7 * DAY_MS))).toBe(7);
    expect(apyWindowDays(at(0), at(24.5 * DAY_MS))).toBe(24);
    expect(apyWindowDays(at(0), at(90 * DAY_MS))).toBe(30);
  });

  it('annualizes the NAV ratio in bps', () => {
    expect(annualizedBps(10_000_000n, 10_000_000n, 30)).toBe(0);
    // +1% over 30 days => (1.01)^(365/30) − 1 ≈ 12.89%.
    expect(annualizedBps(10_100_000n, 10_000_000n, 30)).toBe(1287);
    // −2% over 10 days.
    expect(annualizedBps(9_800_000n, 10_000_000n, 10)).toBe(-5216);
    expect(annualizedBps(0n, 10n, 30)).toBeNull();
    expect(annualizedBps(10n, 0n, 30)).toBeNull();
    expect(annualizedBps(10n, 10n, 0)).toBeNull();
  });
});

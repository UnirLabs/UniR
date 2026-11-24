import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@/")) {
      return nextResolve(new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url).href, context);
    }
    return nextResolve(specifier, context);
  }
});

const { buildValueHistory, rangeGain } =
  await import("../src/features/invest/lib/value-history.ts");
const { withLivePoint, navChange } = await import("../src/features/vault/lib/nav-series.ts");
const { mergeFeed } = await import("../src/features/vault/lib/activity-feed.ts");
const { formatDisplayUnits } = await import("../src/lib/format-units.ts");

const hour = 3_600_000;
const t0 = Date.parse("2026-11-20T00:00:00.000Z");
const iso = (ms) => new Date(ms).toISOString();
const NAV_100 = 1_000_000_000n; // 100 USDC per share (7 decimals)

const deposit = (ledger, at, shares, usdc) => ({
  type: 1,
  shares,
  usdcAmount: usdc,
  ledger,
  createdAt: iso(at),
  eventId: `e${ledger}`
});
const redeem = (ledger, at, shares, usdc, type = 2) => ({
  type,
  shares,
  usdcAmount: type === 3 ? null : usdc,
  ledger,
  createdAt: iso(at),
  eventId: `e${ledger}`
});

test("value history replays shares × NAV/share and an average-cost invested line", () => {
  const samples = [
    { t: t0, nav: NAV_100 },
    { t: t0 + 2 * hour, nav: 1_100_000_000n }, // 110
    { t: t0 + 4 * hour, nav: 1_200_000_000n }, // 120
    { t: t0 + 6 * hour, nav: 1_200_000_000n }
  ];
  const events = [
    // Out of order on purpose: ledger order is authoritative.
    redeem(30n, t0 + 5 * hour, 5_000_000n, 600_000_000n),
    deposit(10n, t0 + hour, 10_000_000n, 1_000_000_000n) // 1 share for 100 USDC
  ];
  const points = buildValueHistory(events, samples);

  // Starts at the first deposit (t0 + 1h), not at the first NAV sample.
  assert.equal(points[0].t, t0 + hour);
  assert.deepEqual(
    points.map((p) => [p.t - t0, p.shares, p.value, p.invested]),
    [
      [hour, 10_000_000n, 1_000_000_000n, 1_000_000_000n], // 1 × 100 (NAV carried forward)
      [2 * hour, 10_000_000n, 1_100_000_000n, 1_000_000_000n], // 1 × 110
      [4 * hour, 10_000_000n, 1_200_000_000n, 1_000_000_000n], // 1 × 120
      [5 * hour, 5_000_000n, 600_000_000n, 500_000_000n], // redeemed half: basis halves
      [6 * hour, 5_000_000n, 600_000_000n, 500_000_000n]
    ]
  );
});

test("value history keeps pre-window holdings, uses the first sample before history, and handles in-kind/over-redeem", () => {
  const samples = [
    { t: t0 + 10 * hour, nav: NAV_100 },
    { t: t0 + 11 * hour, nav: 2_000_000_000n }
  ];
  const events = [
    deposit(1n, t0, 20_000_000n, 2_000_000_000n), // before the window
    redeem(2n, t0 + 10.5 * hour, 10_000_000n, null, 3), // in kind: half of basis removed
    redeem(3n, t0 + 12 * hour, 99_000_000n, 0n) // more than tracked: clamps to zero
  ];
  const points = buildValueHistory(events, samples);
  assert.deepEqual(
    points.map((p) => [p.t - t0, p.shares, p.value, p.invested]),
    [
      [10 * hour, 20_000_000n, 2_000_000_000n, 2_000_000_000n],
      [10.5 * hour, 10_000_000n, 1_000_000_000n, 1_000_000_000n],
      [11 * hour, 10_000_000n, 2_000_000_000n, 1_000_000_000n],
      [12 * hour, 0n, 0n, 0n]
    ]
  );
});

test("range gain excludes deposits/redemptions inside the range and keeps realized gains", () => {
  const samples = [
    { t: t0, nav: NAV_100 },
    { t: t0 + 2 * hour, nav: 1_100_000_000n }, // 110
    { t: t0 + 4 * hour, nav: 1_200_000_000n } // 120
  ];
  // 1 share at 100, another at 100 an hour later, then 1 share redeemed for 120 USDC.
  const events = [
    deposit(1n, t0, 10_000_000n, 1_000_000_000n),
    deposit(2n, t0 + hour, 10_000_000n, 1_000_000_000n),
    redeem(3n, t0 + 4 * hour, 10_000_000n, 1_200_000_000n)
  ];
  const points = buildValueHistory(events, samples);
  const at = (h) => points.find((p) => p.t === t0 + h * hour);
  assert.deepEqual(
    points.map((p) => [p.t - t0, p.value, p.contributed, p.deposited]),
    [
      [0, 1_000_000_000n, 1_000_000_000n, 1_000_000_000n],
      [hour, 2_000_000_000n, 2_000_000_000n, 2_000_000_000n],
      [2 * hour, 2_200_000_000n, 2_000_000_000n, 2_000_000_000n],
      [4 * hour, 1_200_000_000n, 800_000_000n, 2_000_000_000n]
    ]
  );
  // The second deposit is not profit: 2 shares × +10 = +20 on 200 at work (start 100 + 100 in).
  assert.deepEqual(rangeGain(at(0), at(2)), { abs: 200_000_000n, bps: 1000 });
  // Redeeming 1 share at 120 realizes +20; the remaining share is +20 too: +40 on 200.
  assert.deepEqual(rangeGain(at(0), at(4)), { abs: 400_000_000n, bps: 2000 });
  // The raw value change (+20 USDC) would understate it; Δ(value − invested basis) would drop
  // the realized slice (+20). Neither is the headline.
  assert.equal(at(4).value - at(0).value, 200_000_000n);
  assert.deepEqual(rangeGain(at(4), at(4)), { abs: 0n, bps: 0 });
});

test("range gain values in-kind redemptions at NAV and has no % without capital", () => {
  const samples = [
    { t: t0, nav: NAV_100 },
    { t: t0 + 2 * hour, nav: 2_000_000_000n }
  ];
  const events = [
    deposit(1n, t0, 20_000_000n, 2_000_000_000n),
    redeem(2n, t0 + 2 * hour, 10_000_000n, null, 3) // in kind: 1 share × 200 leaves
  ];
  const points = buildValueHistory(events, samples);
  const first = points[0];
  const last = points[points.length - 1];
  assert.equal(last.contributed, 0n); // 200 in − 200 in kind out
  // 2 shares × +100 = +200 on 200, regardless of the in-kind payout.
  assert.deepEqual(rangeGain(first, last), { abs: 2_000_000_000n, bps: 10_000 });
  const empty = { value: 0n, contributed: 0n, deposited: 0n };
  assert.deepEqual(rangeGain(empty, { ...empty, value: 5n }), { abs: 5n, bps: null });
});

test("value history is empty without a deposit or without NAV samples", () => {
  assert.deepEqual(buildValueHistory([], [{ t: t0, nav: NAV_100 }]), []);
  assert.deepEqual(buildValueHistory([deposit(1n, t0, 1n, 1n)], []), []);
  // A redeem with no prior deposit (e.g. shares received by transfer) never starts the chart.
  assert.deepEqual(buildValueHistory([redeem(1n, t0, 1n, 1n)], [{ t: t0, nav: NAV_100 }]), []);
});

test("NAV series appends a newer live point and computes exact change", () => {
  const points = [
    { t: t0, nav: 1_000n },
    { t: t0 + hour, nav: 1_100n }
  ];
  assert.equal(withLivePoint(points, { t: t0 + 2 * hour, nav: 900n }).length, 3);
  assert.equal(withLivePoint(points, { t: t0, nav: 900n }), points); // not newer
  assert.equal(withLivePoint(points, null), points);
  assert.deepEqual(navChange(1_000n, 1_100n), { abs: 100n, bps: 1000 });
  assert.deepEqual(navChange(1_000n, 900n), { abs: -100n, bps: -1000 });
  assert.deepEqual(navChange(0n, 5n), { abs: 5n, bps: null });
});

test("activity feed merges streams by time and holds back rows beyond a paged stream", () => {
  const entry = (id, t) => ({ kind: "vault", id, t, item: {} });
  const { entries, hidden } = mergeFeed([
    { entries: [entry("a", 50), entry("b", 30)], hasNext: true },
    { entries: [entry("c", 40), entry("d", 10), entry("e", null)], hasNext: false }
  ]);
  // "d" (t=10) is older than the oldest loaded row of the paged stream (t=30): held back.
  assert.deepEqual(
    entries.map((e) => e.id),
    ["a", "c", "b", "e"]
  );
  assert.equal(hidden, 1);
  assert.deepEqual(
    mergeFeed([{ entries: [entry("x", 1)], hasNext: false }]).entries.map((e) => e.id),
    ["x"]
  );
});

test("formatDisplayUnits rounds half away from zero with grouping", () => {
  assert.equal(formatDisplayUnits(16_228_350_729n), "1,622.84");
  assert.equal(formatDisplayUnits(-12_345n), "0.00");
  assert.equal(formatDisplayUnits(-50_000n), "-0.01");
  assert.equal(formatDisplayUnits(0n), "0.00");
  assert.equal(formatDisplayUnits(12_345_678_901_234n, 7, 0), "1,234,568");
  assert.equal(formatDisplayUnits(5n, 0, 2), "5.00");
});

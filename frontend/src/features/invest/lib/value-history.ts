/**
 * "Your value over time": replays indexed vault events against NAV/share history.
 *
 * value(t)    = sharesHeld(t) × navPerShare(t) / 10^7
 * invested(t) = average-cost basis (mirrors the backend portfolio summary): deposits add USDC,
 *               redemptions remove `basis × sharesOut / sharesHeld`.
 *
 * Approximation: an event's time is the indexer's `createdAt`, and NAV at time t is the latest
 * sample at or before t (or the first sample after, before history starts). Exact bigint math.
 */
const UNIT = 10_000_000n;
const DEPOSIT = 1;
const REDEEM = 2;
const REDEEM_IN_KIND = 3;

export type ValueEvent = {
  type: number;
  shares: bigint;
  usdcAmount: bigint | null;
  ledger: bigint;
  createdAt: string;
  eventId?: string;
};
type NavSample = { t: number; nav: bigint };
type ValuePoint = { t: number; value: bigint; invested: bigint; shares: bigint };

type State = { t: number; shares: bigint; invested: bigint };

function replay(events: ValueEvent[]): State[] {
  const ordered = events
    .filter((event) => [DEPOSIT, REDEEM, REDEEM_IN_KIND].includes(event.type))
    .map((event) => ({ event, t: Date.parse(event.createdAt) }))
    .filter(({ t }) => !Number.isNaN(t))
    .sort((a, b) =>
      a.event.ledger !== b.event.ledger
        ? a.event.ledger < b.event.ledger
          ? -1
          : 1
        : (a.event.eventId ?? "").localeCompare(b.event.eventId ?? "")
    );
  const states: State[] = [];
  let shares = 0n;
  let invested = 0n;
  let started = false;
  let lastT = -Infinity;
  for (const { event, t } of ordered) {
    if (event.type === DEPOSIT) {
      started = true;
      shares += event.shares;
      invested += event.usdcAmount ?? 0n;
    } else if (!started) {
      continue; // The chart starts at the first deposit.
    } else if (shares === 0n || event.shares > shares) {
      shares = 0n;
      invested = 0n;
    } else {
      invested -= (invested * event.shares) / shares;
      shares -= event.shares;
    }
    // Ledger order is authoritative; keep the timeline monotonic if createdAt disagrees.
    lastT = Math.max(lastT, t);
    states.push({ t: lastT, shares, invested });
  }
  return states;
}

function navAt(samples: NavSample[], t: number): bigint | null {
  let candidate: NavSample | undefined;
  for (const sample of samples) {
    if (sample.t <= t) candidate = sample;
    else break;
  }
  return (candidate ?? samples[0])?.nav ?? null;
}

/**
 * Builds the value series for the NAV samples of one range (ascending by `t`). Event points
 * inside the window are included so deposits/redeems show as steps. Empty before any deposit.
 */
export function buildValueHistory(events: ValueEvent[], navSamples: NavSample[]): ValuePoint[] {
  const states = replay(events);
  const samples = [...navSamples].sort((a, b) => a.t - b.t);
  if (states.length === 0 || samples.length === 0) return [];
  const start = Math.max(states[0]!.t, samples[0]!.t);
  const times = new Set<number>();
  for (const sample of samples) if (sample.t >= start) times.add(sample.t);
  for (const state of states) if (state.t >= start) times.add(state.t);

  const points: ValuePoint[] = [];
  for (const t of [...times].sort((a, b) => a - b)) {
    let state: State | undefined;
    for (const candidate of states) {
      if (candidate.t <= t) state = candidate;
      else break;
    }
    const nav = navAt(samples, t);
    if (!state || nav === null) continue;
    points.push({
      t,
      value: (state.shares * nav) / UNIT,
      invested: state.invested,
      shares: state.shares
    });
  }
  return points;
}

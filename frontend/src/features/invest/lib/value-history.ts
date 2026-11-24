/**
 * "Your value over time": replays indexed vault events against NAV/share history.
 *
 * value(t)    = sharesHeld(t) × navPerShare(t) / 10^7
 * invested(t) = average-cost basis (mirrors the backend portfolio summary): deposits add USDC,
 *               redemptions remove `basis × sharesOut / sharesHeld`.
 *
 * contributed(t) = net cash put in: deposits (USDC paid) minus redemptions (USDC received; an
 *               in-kind redemption is valued at shares × NAV/share at the event).
 * deposited(t)    = cumulative deposits (USDC paid), used as the denominator of `rangeGain`.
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
type ValuePoint = {
  t: number;
  value: bigint;
  invested: bigint;
  shares: bigint;
  contributed: bigint;
  deposited: bigint;
};

/**
 * `deposit`: USDC paid in by the event. `withdrawal`: USDC received, or null when the payout is
 * not in USDC (in kind) and is valued at `removed` shares × NAV instead.
 */
type State = {
  t: number;
  shares: bigint;
  invested: bigint;
  deposit: bigint;
  withdrawal: bigint | null;
  removed: bigint;
};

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
    let deposit = 0n;
    let withdrawal: bigint | null = null;
    let removed = 0n;
    if (event.type === DEPOSIT) {
      started = true;
      shares += event.shares;
      deposit = event.usdcAmount ?? 0n;
      invested += deposit;
    } else if (!started) {
      continue; // The chart starts at the first deposit.
    } else {
      withdrawal = event.usdcAmount;
      removed = event.shares > shares ? shares : event.shares;
      if (shares === 0n || event.shares > shares) {
        shares = 0n;
        invested = 0n;
      } else {
        invested -= (invested * event.shares) / shares;
        shares -= event.shares;
      }
    }
    // Ledger order is authoritative; keep the timeline monotonic if createdAt disagrees.
    lastT = Math.max(lastT, t);
    states.push({ t: lastT, shares, invested, deposit, withdrawal, removed });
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
  let contributed = 0n;
  let deposited = 0n;
  const flows = states.map((state) => {
    const out = state.withdrawal ?? (state.removed * (navAt(samples, state.t) ?? 0n)) / UNIT;
    deposited += state.deposit;
    contributed += state.deposit - out;
    return { contributed, deposited };
  });
  const start = Math.max(states[0]!.t, samples[0]!.t);
  const times = new Set<number>();
  for (const sample of samples) if (sample.t >= start) times.add(sample.t);
  for (const state of states) if (state.t >= start) times.add(state.t);

  const points: ValuePoint[] = [];
  for (const t of [...times].sort((a, b) => a - b)) {
    let index = -1;
    for (const [i, candidate] of states.entries()) {
      if (candidate.t <= t) index = i;
      else break;
    }
    const state = states[index];
    const flow = flows[index];
    const nav = navAt(samples, t);
    if (!state || !flow || nav === null) continue;
    points.push({
      t,
      value: (state.shares * nav) / UNIT,
      invested: state.invested,
      shares: state.shares,
      contributed: flow.contributed,
      deposited: flow.deposited
    });
  }
  return points;
}

/**
 * Investment gain between two points of one series, excluding money moved in or out:
 * `Δ(value − contributed)`, i.e. the value change minus net deposits/redemptions in between.
 * Realized gains from redemptions inside the range count (unlike `Δ(value − invested)`, where the
 * average-cost basis drops a redeemed slice's gain).
 *
 * `bps` is relative to the capital at work: the value at `from` plus deposits made after it
 * (a simple, always non-negative basis; null when it is zero).
 */
export function rangeGain(
  from: Pick<ValuePoint, "value" | "contributed" | "deposited">,
  to: Pick<ValuePoint, "value" | "contributed" | "deposited">
): { abs: bigint; bps: number | null } {
  const abs = to.value - from.value - (to.contributed - from.contributed);
  const basis = from.value + (to.deposited - from.deposited);
  if (basis <= 0n) return { abs, bps: null };
  const bps = Number((abs * 10_000n) / basis);
  return { abs, bps: Number.isSafeInteger(bps) ? bps : null };
}

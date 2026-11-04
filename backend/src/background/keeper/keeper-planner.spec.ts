import { planKeeper, type Basket } from './keeper-planner';
import { KeeperEventType, SwapSide } from './keeper.entity';

const cashBasket = (cash: bigint): Basket => ({
  cash,
  nav: cash,
  supply: cash,
  reserveBps: 1000,
  slippageBps: 100,
  holdings: ['D', 'B', 'C', 'A'].map((token) => ({
    token,
    balance: 0n,
    value: 0n,
    weightBps: 2500,
  })),
});
const plan = (basket: Basket, eventType = KeeperEventType.DEPOSIT) =>
  planKeeper({
    vault: 'vault',
    usdc: 'USDC',
    eventId: 'event-1',
    eventType,
    basket,
    minLeg: 100000n,
    lowWatermarkBps: 5000,
  });

describe('deterministic bigint keeper planner', () => {
  it('allocates four buy legs, retaining 10% cash and enforcing positive min out', () => {
    const legs = plan(cashBasket(10000000n));
    expect(legs).toHaveLength(4);
    expect(legs.map((l) => l.tokenOut)).toEqual(['A', 'B', 'C', 'D']);
    expect(
      legs.every(
        (l) =>
          l.side === SwapSide.BUY &&
          l.amountIn === '2250000' &&
          l.minOut === '22275',
      ),
    ).toBe(true);
  });
  it('is independent of holding iteration order and safe beyond Number precision', () => {
    const b = cashBasket((1n << 100n) + 123456789n);
    const first = plan(b);
    expect(first).toEqual(plan({ ...b, holdings: [...b.holdings].reverse() }));
    expect(new Set(first.map((l) => l.intentId)).size).toBe(4);
    expect(
      first.reduce((n, l) => n + BigInt(l.amountIn), 0n),
    ).toBeLessThanOrEqual(b.cash - b.nav / 10n);
    expect(first).toEqual(plan(b));
  });
  it('restores reserve by proportional overweight sells including slippage allowance', () => {
    const b = cashBasket(0n);
    b.holdings = b.holdings.map((h) => ({
      ...h,
      balance: 250000n,
      value: 25000000n,
    }));
    b.nav = 100000000n;
    b.supply = 100000000n;
    const legs = plan(b, KeeperEventType.REDEEM);
    expect(legs).toHaveLength(4);
    expect(
      legs.every((l) => l.side === SwapSide.SELL && l.tokenOut === 'USDC'),
    ).toBe(true);
    const minimumCash = legs.reduce((n, l) => n + BigInt(l.minOut), 0n);
    expect(minimumCash).toBeGreaterThanOrEqual(b.nav / 10n - 400n);
    expect(minimumCash).toBeLessThanOrEqual(b.nav / 10n);
  });
  it('has no supply/dust/healthy reserve churn and never buys on a reserve tick', () => {
    expect(plan({ ...cashBasket(10000000n), supply: 0n })).toEqual([]);
    expect(plan(cashBasket(1n))).toEqual([]);
    expect(plan(cashBasket(100000n))).toEqual([]);
    expect(plan(cashBasket(10000000n), KeeperEventType.RESERVE_CHECK)).toEqual(
      [],
    );
    const b = cashBasket(1000000n);
    b.holdings = b.holdings.map((h) => ({
      ...h,
      balance: 22500n,
      value: 2250000n,
    }));
    b.nav = 10000000n;
    expect(plan(b)).toEqual([]);
  });
  it('buys only underweights and rejects inconsistent/non-mock valuations', () => {
    const b = cashBasket(10000000n);
    b.holdings[0] = { ...b.holdings[0], balance: 100000n, value: 10000000n };
    b.nav += 10000000n;
    expect(plan(b).map((l) => l.tokenOut)).not.toContain('D');
    b.holdings[0].value++;
    expect(() => plan(b)).toThrow('MOCK');
  });
});

import { fairOut, planKeeper, usdValue, type Basket } from './keeper-planner';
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
    price: 10_000_000n,
    exponent: -5,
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
  it('buys only underweights and rejects inconsistent valuations', () => {
    const b = cashBasket(10000000n);
    b.holdings[0] = { ...b.holdings[0], balance: 100000n, value: 10000000n };
    b.nav += 10000000n;
    expect(plan(b).map((l) => l.tokenOut)).not.toContain('D');
    b.holdings[0].value++;
    expect(() => plan(b)).toThrow('Invalid basket holdings');
  });

  it('plans buy and sell legs using real stock prices (AAPL $349.08, NVDA $165.05, TSLA $385.46, SPY $722.29) with contract rounding parity', () => {
    const realPrices: Record<string, bigint> = {
      AAPL: 34_908_000n,
      NVDA: 16_505_000n,
      SPY: 72_229_000n,
      TSLA: 38_546_000n,
    };
    const buyBasket: Basket = {
      cash: 1_000_000_000n, // $100 USDC
      nav: 1_000_000_000n,
      supply: 1_000_000_000n,
      reserveBps: 1000,
      slippageBps: 100,
      holdings: Object.entries(realPrices).map(([token, price]) => ({
        token,
        balance: 0n,
        price,
        exponent: -5,
        value: 0n,
        weightBps: 2500,
      })),
    };
    const buyLegs = plan(buyBasket);
    expect(buyLegs).toHaveLength(4);
    for (const leg of buyLegs) {
      expect(leg.side).toBe(SwapSide.BUY);
      expect(leg.amountIn).toBe('225000000'); // $22.50 USDC each
      const price = realPrices[leg.tokenOut];
      // Exact parity with contracts/index-vault/src/sodax.rs::fair_out(buy=true)
      const expectedFair = (225_000_000n * 100_000n) / price;
      const expectedMinOut = (expectedFair * 9900n) / 10000n;
      expect(leg.minOut).toBe(expectedMinOut.toString());
    }
    // Check AAPL ($349.08) and SPY ($722.29) explicitly:
    // AAPL: floor(225_000_000 * 1e5 / 34_908_000) = 644_551; * 0.99 = 638_105
    expect(buyLegs.find((l) => l.tokenOut === 'AAPL')?.minOut).toBe('638105');
    // SPY: floor(225_000_000 * 1e5 / 72_229_000) = 311_509; * 0.99 = 308_393
    expect(buyLegs.find((l) => l.tokenOut === 'SPY')?.minOut).toBe('308393');

    // Now test reserve restoration sell with real prices & non-trivial floor values.
    const balances: Record<string, bigint> = {
      AAPL: 716_168n, // ~$250.00
      NVDA: 1_514_692n, // ~$250.00
      SPY: 346_121n, // ~$250.00
      TSLA: 648_575n, // ~$250.00
    };
    const holdings = Object.entries(realPrices).map(([token, price]) => {
      const balance = balances[token];
      return {
        token,
        balance,
        price,
        exponent: -5,
        value: usdValue(balance, price, -5),
        weightBps: 2500,
      };
    });
    const nav = holdings.reduce((sum, h) => sum + h.value, 0n);
    const sellBasket: Basket = {
      cash: 0n,
      nav,
      supply: nav,
      reserveBps: 1000,
      slippageBps: 100,
      holdings,
    };
    const sellLegs = plan(sellBasket, KeeperEventType.REDEEM);
    expect(sellLegs).toHaveLength(4);
    for (const leg of sellLegs) {
      expect(leg.side).toBe(SwapSide.SELL);
      expect(leg.tokenOut).toBe('USDC');
      const price = realPrices[leg.tokenIn];
      const amountIn = BigInt(leg.amountIn);
      const expectedFairUsdc = (amountIn * price) / 100_000n;
      expect(leg.minOut).toBe(((expectedFairUsdc * 9900n) / 10000n).toString());
    }
    const minCash = sellLegs.reduce((sum, l) => sum + BigInt(l.minOut), 0n);
    expect(minCash).toBeGreaterThanOrEqual(nav / 10n - 5_000n);
    expect(minCash).toBeLessThanOrEqual(nav / 10n);
  });

  it('matches contract usdValue and fairOut across positive, zero, and negative exponents', () => {
    // 1.0000000 token at $349.08 (exp -5) -> 349.0800000 USDC
    expect(usdValue(10_000_000n, 34_908_000n, -5)).toBe(3_490_800_000n);
    // Floor rounding on fractional stroop: 1 stroop at $722.29 -> floor(72229000 / 100000) = 722
    expect(usdValue(1n, 72_229_000n, -5)).toBe(722n);
    // Zero exponent ($350)
    expect(usdValue(10_000_000n, 350n, 0)).toBe(3_500_000_000n);
    expect(fairOut(3_500_000_000n, 350n, 0, true)).toBe(10_000_000n);
    // Positive exponent ($300 as price=3, exp=2)
    expect(usdValue(10_000_000n, 3n, 2)).toBe(3_000_000_000n);
    expect(fairOut(3_000_000_000n, 3n, 2, true)).toBe(10_000_000n);
    expect(fairOut(10_000_000n, 3n, 2, false)).toBe(3_000_000_000n);
  });
});

import { createHash } from 'node:crypto';

import { check } from '@/libs/soroban/testnet-safety';

import { KeeperEventType, SwapSide } from './keeper.entity';

export type Holding = {
  token: string;
  balance: bigint;
  value: bigint;
  weightBps: number;
};
export type Basket = {
  cash: bigint;
  nav: bigint;
  supply: bigint;
  holdings: Holding[];
  reserveBps: number;
  slippageBps: number;
};
export type PlannedLeg = {
  intentId: string;
  side: SwapSide;
  legIndex: number;
  tokenIn: string;
  tokenOut: string;
  amountIn: string;
  minOut: string;
};
const BPS = 10_000n;
const min = (a: bigint, b: bigint) => (a < b ? a : b);
const max = (a: bigint, b: bigint) => (a > b ? a : b);
const ceil = (a: bigint, b: bigint) => (a + b - 1n) / b;

export function intentId(
  vault: string,
  event: string,
  side: SwapSide,
  token: string,
): string {
  return createHash('sha256')
    .update(`${vault}|${event}|${side}|${token}`)
    .digest('hex');
}

/** All amounts are 7-decimal units. Prices are explicitly fixed MOCK $100. */
export function planKeeper(input: {
  vault: string;
  usdc: string;
  eventId: string;
  eventType: KeeperEventType;
  basket: Basket;
  minLeg: bigint;
  lowWatermarkBps: number;
}): PlannedLeg[] {
  const { basket: b, minLeg } = input;
  check(
    b.cash >= 0n && b.nav >= b.cash && b.supply >= 0n && minLeg >= 100_000n,
    'Invalid keeper planning amounts.',
  );
  check(
    Number.isInteger(b.reserveBps) &&
      b.reserveBps >= 0 &&
      b.reserveBps <= 10000 &&
      Number.isInteger(b.slippageBps) &&
      b.slippageBps >= 0 &&
      b.slippageBps <= 500,
    'Invalid execution basis points.',
  );
  check(
    Number.isInteger(input.lowWatermarkBps) &&
      input.lowWatermarkBps > 0 &&
      input.lowWatermarkBps <= 10000,
    'Invalid reserve watermark.',
  );
  check(
    b.holdings.reduce((sum, h) => sum + h.weightBps, 0) === 10000 &&
      new Set(b.holdings.map((h) => h.token)).size === b.holdings.length &&
      b.holdings.every(
        (h) =>
          h.balance >= 0n &&
          h.value === h.balance * 100n &&
          Number.isInteger(h.weightBps) &&
          h.weightBps > 0,
      ),
    'Invalid MOCK basket holdings.',
  );
  check(
    b.nav === b.cash + b.holdings.reduce((sum, h) => sum + h.value, 0n),
    'NAV does not match holdings.',
  );
  if (b.supply === 0n) return [];
  const reserve = (b.nav * BigInt(b.reserveBps)) / BPS;
  const sell = b.cash < (reserve * BigInt(input.lowWatermarkBps)) / BPS;
  const buy =
    input.eventType === KeeperEventType.DEPOSIT && b.cash > reserve + minLeg;
  if (!sell && !buy) return [];
  const side = sell ? SwapSide.SELL : SwapSide.BUY;
  const capacities = [...b.holdings]
    .sort((a, c) => (a.token < c.token ? -1 : 1))
    .map((h) => {
      const target = ((b.nav - reserve) * BigInt(h.weightBps)) / BPS;
      return {
        h,
        capacity: max(0n, sell ? h.value - target : target - h.value),
      };
    });
  const total = capacities.reduce((sum, h) => sum + h.capacity, 0n);
  if (total === 0n) return [];
  // Account for the accepted slippage floor when restoring reserve via sells.
  const budget = sell
    ? min(
        b.nav - b.cash,
        ceil((reserve - b.cash) * BPS, BPS - BigInt(b.slippageBps)),
      )
    : min(total, b.cash - reserve);
  const legs: PlannedLeg[] = [];
  for (const { h, capacity } of capacities) {
    const value = min(sell ? h.value : capacity, (budget * capacity) / total);
    if (value < minLeg) continue;
    const amount = sell ? min(h.balance, value / 100n) : value;
    const fair = sell ? amount * 100n : amount / 100n;
    const minimum = (fair * (BPS - BigInt(b.slippageBps))) / BPS;
    if (minimum <= 0n || (sell ? amount * 100n : amount) < minLeg) continue;
    legs.push({
      intentId: intentId(input.vault, input.eventId, side, h.token),
      side,
      legIndex: legs.length,
      tokenIn: sell ? h.token : input.usdc,
      tokenOut: sell ? input.usdc : h.token,
      amountIn: amount.toString(),
      minOut: minimum.toString(),
    });
  }
  return legs;
}

import { createHash } from 'node:crypto';

import { check } from '@/libs/soroban/testnet-safety';

import { KeeperEventType, SwapSide } from './keeper.entity';

export type Holding = {
  token: string;
  balance: bigint;
  price: bigint;
  exponent: number;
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
const TOKEN_DECIMALS = 7;
const MAX_I64 = (1n << 63n) - 1n;
const min = (a: bigint, b: bigint) => (a < b ? a : b);
const max = (a: bigint, b: bigint) => (a > b ? a : b);
const ceil = (a: bigint, b: bigint) => (a + b - 1n) / b;

/**
 * Mirrors contracts/index-vault/src/pricing.rs::value.
 * Returns 7-decimal USD value (floored) for a constituent token balance.
 */
export function usdValue(
  balance: bigint,
  price: bigint,
  exponent: number,
  decimals = TOKEN_DECIMALS,
): bigint {
  check(
    balance >= 0n &&
      price > 0n &&
      price <= MAX_I64 &&
      Number.isInteger(exponent) &&
      exponent >= -18 &&
      exponent <= 18 &&
      Number.isInteger(decimals) &&
      decimals >= 0 &&
      decimals <= 18,
    'Invalid price valuation inputs.',
  );
  const scale = 7 + exponent - decimals;
  const product = balance * price;
  const factor = 10n ** BigInt(Math.abs(scale));
  return scale >= 0 ? product * factor : product / factor;
}

/**
 * Mirrors contracts/index-vault/src/sodax.rs::fair_out.
 * - buy = true:  amount is 7-decimal USDC in -> floored constituent token units out.
 * - buy = false: amount is constituent token units in -> floored 7-decimal USDC out.
 */
export function fairOut(
  amount: bigint,
  price: bigint,
  exponent: number,
  buy: boolean,
  decimals = TOKEN_DECIMALS,
): bigint {
  check(
    amount >= 0n &&
      price > 0n &&
      price <= MAX_I64 &&
      Number.isInteger(exponent) &&
      exponent >= -18 &&
      exponent <= 18 &&
      Number.isInteger(decimals) &&
      decimals >= 0 &&
      decimals <= 18,
    'Invalid fair-out inputs.',
  );
  const scale = 7 + exponent - decimals;
  const factor = 10n ** BigInt(Math.abs(scale));
  let numerator = amount;
  let denominator = 1n;
  if (buy) {
    denominator = price;
  } else {
    numerator *= price;
  }
  if (scale >= 0 === buy) {
    denominator *= factor;
  } else {
    numerator *= factor;
  }
  return numerator / denominator;
}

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

/** All amounts are 7-decimal units. Uses per-holding oracle prices from the NAV snapshot. */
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
          h.price > 0n &&
          h.price <= MAX_I64 &&
          Number.isInteger(h.exponent) &&
          h.exponent >= -18 &&
          h.exponent <= 18 &&
          h.value === usdValue(h.balance, h.price, h.exponent) &&
          Number.isInteger(h.weightBps) &&
          h.weightBps > 0,
      ),
    'Invalid basket holdings.',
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
    const amount = sell
      ? min(h.balance, fairOut(value, h.price, h.exponent, true))
      : value;
    const fair = fairOut(amount, h.price, h.exponent, !sell);
    const minimum = (fair * (BPS - BigInt(b.slippageBps))) / BPS;
    const legUsd = sell ? fair : amount;
    if (minimum <= 0n || legUsd < minLeg) continue;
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

import { formatUnits } from "@/lib/format-units";

import { previewUsdc } from "@/features/invest/lib/amounts";

const UNIT = 10_000_000n;
const BPS = 10_000n;

export type PositionSummaryInput = {
  sharesFromEvents: bigint;
  totalDepositedUsdc: bigint;
  totalRedeemedUsdc: bigint;
  costBasisUsdc: bigint;
  realizedPnlUsdc: bigint;
  basisIncomplete: boolean;
};

export type PositionNavInput = {
  total_value: bigint;
  total_supply: bigint;
  nav_per_share: bigint;
};

export type ComputedPosition = {
  shares: bigint;
  currentValueUsdc: bigint | null;
  ownershipBps: number | null;
  costBasisUsdc: bigint | null;
  avgEntryNav: bigint | null;
  currentNavPerShare: bigint | null;
  navChangeBps: number | null;
  unrealizedPnlUsdc: bigint | null;
  unrealizedPnlBps: number | null;
  realizedPnlUsdc: bigint | null;
  totalDepositedUsdc: bigint | null;
  totalRedeemedUsdc: bigint | null;
  sharesMismatch: boolean;
  basisIncomplete: boolean;
};

function ratioBps(numerator: bigint, denominator: bigint): number | null {
  if (denominator <= 0n) return null;
  const bps = Number((numerator * BPS) / denominator);
  return Number.isSafeInteger(bps) ? bps : null;
}

export function computePosition(input: {
  summary?: PositionSummaryInput | null;
  shares: bigint;
  nav?: PositionNavInput | null;
}): ComputedPosition {
  const { summary, shares, nav } = input;
  const currentValueUsdc = nav ? previewUsdc(shares, nav) : null;
  const ownershipBps = nav
    ? nav.total_supply > 0n
      ? Math.min(10_000, Number((shares * BPS) / nav.total_supply))
      : 0
    : null;

  if (!summary) {
    return {
      shares,
      currentValueUsdc,
      ownershipBps,
      costBasisUsdc: null,
      avgEntryNav: null,
      currentNavPerShare: nav?.nav_per_share ?? null,
      navChangeBps: null,
      unrealizedPnlUsdc: null,
      unrealizedPnlBps: null,
      realizedPnlUsdc: null,
      totalDepositedUsdc: null,
      totalRedeemedUsdc: null,
      sharesMismatch: false,
      basisIncomplete: false
    };
  }

  const avgEntryNav =
    summary.sharesFromEvents > 0n && summary.costBasisUsdc > 0n
      ? (summary.costBasisUsdc * UNIT) / summary.sharesFromEvents
      : null;

  const navChangeBps =
    avgEntryNav !== null && nav ? ratioBps(nav.nav_per_share - avgEntryNav, avgEntryNav) : null;

  const unrealizedPnlUsdc =
    currentValueUsdc !== null ? currentValueUsdc - summary.costBasisUsdc : null;

  const unrealizedPnlBps =
    unrealizedPnlUsdc !== null && summary.costBasisUsdc > 0n
      ? ratioBps(unrealizedPnlUsdc, summary.costBasisUsdc)
      : null;

  return {
    shares,
    currentValueUsdc,
    ownershipBps,
    costBasisUsdc: summary.costBasisUsdc,
    avgEntryNav,
    currentNavPerShare: nav?.nav_per_share ?? null,
    navChangeBps,
    unrealizedPnlUsdc,
    unrealizedPnlBps,
    realizedPnlUsdc: summary.realizedPnlUsdc,
    totalDepositedUsdc: summary.totalDepositedUsdc,
    totalRedeemedUsdc: summary.totalRedeemedUsdc,
    sharesMismatch: summary.sharesFromEvents !== shares,
    basisIncomplete: summary.basisIncomplete
  };
}

export function formatSignedUnits(value: bigint, decimals = 7): string {
  return value > 0n ? `+${formatUnits(value, decimals)}` : formatUnits(value, decimals);
}

export function formatSignedPercent(bps: number): string {
  const sign = bps > 0 ? "+" : bps < 0 ? "-" : "";
  return `${sign}${(Math.abs(bps) / 100).toFixed(2)}%`;
}

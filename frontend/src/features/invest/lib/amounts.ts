/** Exact bigint math mirroring contracts/index-vault (virtual share + virtual USDC unit). */
const BPS = 10_000n;
/** Default protection between the simulated quote and on-chain execution. */
export const DEFAULT_SLIPPAGE_BPS = 50;

/** Parses a user-entered decimal into base units without floating point. */
export function parseAmount(input: string, decimals = 7): bigint {
  const value = input.trim();
  const match = /^(\d*)(?:\.(\d*))?$/.exec(value);
  if (!match || (!match[1] && !match[2])) throw new RangeError("Enter a valid amount.");
  const [, whole = "", fraction = ""] = match;
  if (fraction.length > decimals) {
    throw new RangeError(`Use at most ${decimals} decimal places.`);
  }
  const units = BigInt((whole || "0") + fraction.padEnd(decimals, "0"));
  if (units <= 0n) throw new RangeError("Enter an amount greater than zero.");
  if (units >= 1n << 126n) throw new RangeError("Amount is too large.");
  return units;
}

/** Returns null instead of throwing (for live form validation). */
export function tryParseAmount(input: string, decimals = 7): bigint | null {
  try {
    return parseAmount(input, decimals);
  } catch {
    return null;
  }
}

export function applySlippage(value: bigint, slippageBps = DEFAULT_SLIPPAGE_BPS): bigint {
  if (!Number.isInteger(slippageBps) || slippageBps < 0 || slippageBps > 10_000) {
    throw new RangeError("Invalid slippage.");
  }
  return (value * (BPS - BigInt(slippageBps))) / BPS;
}

type NavTotals = { total_value: bigint; total_supply: bigint };

/** deposit(): shares = usdc × (supply + 1) / (NAV + 1). */
export function previewShares(usdc: bigint, nav: NavTotals): bigint {
  return (usdc * (nav.total_supply + 1n)) / (nav.total_value + 1n);
}

/** redeem(): usdc = shares × (NAV + 1) / (supply + 1). */
export function previewUsdc(shares: bigint, nav: NavTotals): bigint {
  return (shares * (nav.total_value + 1n)) / (nav.total_supply + 1n);
}

/** Largest share amount whose USDC payout fits idle USDC, capped by the holder's balance. */
export function maxSharesForUsdc(idleUsdc: bigint, nav: NavTotals, balance: bigint): bigint {
  if (idleUsdc <= 0n || balance <= 0n) return 0n;
  // floor(s(T+1)/(S+1)) ≤ idle  ⟺  s ≤ ((idle+1)(S+1) − 1) / (T+1)
  const max = ((idleUsdc + 1n) * (nav.total_supply + 1n) - 1n) / (nav.total_value + 1n);
  return max < balance ? max : balance;
}

/** Actual weight of a holding in basis points of total NAV (0 when NAV is zero). */
export function weightBps(value: bigint, totalValue: bigint): number {
  return totalValue > 0n ? Number((value * BPS) / totalValue) : 0;
}

export function formatBps(bps: number): string {
  return `${(bps / 100).toFixed(2)}%`;
}

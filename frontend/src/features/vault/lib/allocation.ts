import { contractsConfig } from "@/config/contracts.config";

import { weightBps } from "@/features/invest/lib/amounts";
import type { Constituent } from "@/features/vault/schemas/vault.schema";

type NavHolding = {
  token: string;
  balance: bigint;
  price: bigint;
  exponent: number;
  value: bigint;
};
type NavInput = { usdc_balance: bigint; total_value: bigint; holdings: NavHolding[] };

export type AllocationRow = {
  key: string;
  code: string;
  name: string;
  balance: bigint;
  decimals: number;
  /** null for the USDC reserve (priced at 1). */
  price: { price: bigint; exponent: number } | null;
  value: bigint;
  actualBps: number;
  /** Target share of total NAV; stocks share what remains after the USDC reserve. */
  targetBps: number | null;
};

const names: Record<string, string> = {
  AAPL: "Apple",
  NVDA: "Nvidia",
  TSLA: "Tesla",
  SPY: "S&P 500 ETF"
};

export const assetCodeOf = (token: string): string =>
  token === contractsConfig.usdc
    ? "USDC"
    : (contractsConfig.feeds.find((feed) => feed.token === token)?.code ?? "Unknown");

/** Actual custody weights vs target: the USDC reserve first, then each basket holding. */
export function allocationRows(
  nav: NavInput,
  constituents: Constituent[],
  reserveBps: number | null
): AllocationRow[] {
  const reserve = reserveBps ?? 0;
  return [
    {
      key: "usdc",
      code: "USDC",
      name: "Cash reserve",
      balance: nav.usdc_balance,
      decimals: 7,
      price: null,
      value: nav.usdc_balance,
      actualBps: weightBps(nav.usdc_balance, nav.total_value),
      targetBps: reserveBps
    },
    ...nav.holdings.map((holding) => {
      const constituent = constituents.find((item) => item.token === holding.token);
      const code = assetCodeOf(holding.token);
      return {
        key: holding.token,
        code,
        name: names[code] ?? code,
        balance: holding.balance,
        decimals: constituent?.decimals ?? 7,
        price: { price: holding.price, exponent: holding.exponent },
        value: holding.value,
        actualBps: weightBps(holding.value, nav.total_value),
        targetBps: constituent ? (constituent.weight_bps * (10_000 - reserve)) / 10_000 : null
      };
    })
  ];
}

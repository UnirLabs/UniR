"use client";

import { useEffect, useMemo } from "react";

import { loadActivity, useInvestorActivityStore } from "@/stores/investor-activity.store";

import { isPortfolioSyncing, usePortfolio } from "@/features/invest/hooks/use-portfolio";
import { computePosition, type PositionNavInput } from "@/features/invest/lib/position";
import { useShareBalance } from "@/features/vault/hooks/use-share-balance";

/** On-chain share balance + indexed portfolio → cost basis and PnL at the given NAV. */
export function useInvestorPosition(address: string | null, nav?: PositionNavInput) {
  const balance = useShareBalance(address ?? "");
  const activities = useInvestorActivityStore((state) =>
    address ? state.byAddress[address] : undefined
  );

  useEffect(() => {
    if (address) loadActivity(address);
  }, [address]);

  const latestActivityLedger = useMemo(() => {
    if (!activities?.length) return null;
    let max: number | null = null;
    for (const item of activities) {
      if (item.kind === "restore" || item.status !== "SUCCESS" || !item.ledger) continue;
      if (max === null || item.ledger > max) max = item.ledger;
    }
    return max;
  }, [activities]);

  const shares = balance.data?.balance;
  const portfolio = usePortfolio(address, { onChainShares: shares, latestActivityLedger });
  const position =
    shares !== undefined ? computePosition({ summary: portfolio.data, shares, nav }) : null;
  const syncing = isPortfolioSyncing({
    portfolio: portfolio.data,
    onChainShares: shares,
    latestActivityLedger
  });
  const hasHistory =
    portfolio.data !== undefined &&
    (portfolio.data.events.length > 0 ||
      portfolio.data.totalDepositedUsdc > 0n ||
      portfolio.data.totalRedeemedUsdc > 0n ||
      portfolio.data.inKindShares > 0n);

  return { balance, portfolio, position, syncing, hasHistory };
}

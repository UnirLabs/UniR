"use client";

import { useRef } from "react";

import { useQuery } from "@tanstack/react-query";

import { getPortfolio } from "@/features/invest/api/get-portfolio.api";
import { investKeys } from "@/features/invest/api/query-keys";
import type { Portfolio } from "@/features/invest/schemas/portfolio.schema";

const SYNC_POLL_MS = 10_000;
const MAX_SYNC_POLL_MS = 120_000;

export function isPortfolioSyncing(input: {
  portfolio?: Portfolio;
  onChainShares?: bigint;
  latestActivityLedger?: number | null;
}): boolean {
  const { portfolio, onChainShares, latestActivityLedger } = input;
  if (!portfolio || onChainShares === undefined) return false;
  if (portfolio.sharesFromEvents === onChainShares) return false;
  if (!latestActivityLedger) return false;
  const indexed = portfolio.indexing.indexedThroughLedger;
  return indexed === null || BigInt(latestActivityLedger) > indexed;
}

export function usePortfolio(
  address: string | null,
  options?: { onChainShares?: bigint; latestActivityLedger?: number | null }
) {
  const syncingSince = useRef<number | null>(null);
  const onChainShares = options?.onChainShares;
  const latestActivityLedger = options?.latestActivityLedger;

  return useQuery({
    queryKey: investKeys.portfolio(address ?? ""),
    queryFn: () => getPortfolio(address!),
    enabled: Boolean(address),
    retry: false,
    staleTime: 15_000,
    structuralSharing: false,
    refetchInterval: (query) => {
      const portfolio = query.state.data;
      const syncing = isPortfolioSyncing({ portfolio, onChainShares, latestActivityLedger });
      if (!syncing || !portfolio?.indexing.enabled) {
        syncingSince.current = null;
        return false;
      }
      syncingSince.current ??= Date.now();
      return Date.now() - syncingSince.current < MAX_SYNC_POLL_MS ? SYNC_POLL_MS : false;
    }
  });
}

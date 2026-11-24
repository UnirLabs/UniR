"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Asset } from "@stellar/stellar-sdk";

import {
  fundWithFriendbot,
  getInvestorAccount
} from "@/features/invest/api/get-investor-account.api";
import { investKeys } from "@/features/invest/api/query-keys";
import { addTrustlines } from "@/features/invest/api/soroban-tx.api";
import { txErrorMessage } from "@/features/invest/lib/tx-errors";
import { vaultKeys } from "@/features/vault/api/query-keys";

export const useInvestorAccount = (address: string | null) =>
  useQuery({
    queryKey: investKeys.account(address ?? ""),
    queryFn: () => getInvestorAccount(address!),
    enabled: Boolean(address),
    retry: false,
    staleTime: 15_000,
    structuralSharing: false
  });

/** Refreshes every read that a confirmed investor transaction can change. */
export function useRefreshInvestorReads() {
  const queryClient = useQueryClient();
  return (address: string) =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: investKeys.account(address) }),
      queryClient.invalidateQueries({ queryKey: investKeys.portfolio(address) }),
      queryClient.invalidateQueries({ queryKey: vaultKeys.balance(address) }),
      queryClient.invalidateQueries({ queryKey: vaultKeys.nav() }),
      queryClient.invalidateQueries({ queryKey: vaultKeys.activityAll() })
    ]);
}

/** Keeper ingester polls every ~5 s, so indexed reads (activity, portfolio) lag the ledger. */
export const INDEXER_LAG_MS = 10_000;

export function useAddTrustlines(address: string | null) {
  const refresh = useRefreshInvestorReads();
  return useMutation({
    mutationFn: async (assets: Asset[]) => {
      if (!address) throw new Error("Connect a wallet first.");
      try {
        const result = await addTrustlines(address, assets);
        if (result.status !== "SUCCESS") {
          throw new Error(
            `Trustline transaction ${result.status.toLowerCase()}${result.reason ? ` (${result.reason})` : ""}.`
          );
        }
        return result;
      } catch (error) {
        throw new Error(txErrorMessage(error), { cause: error });
      }
    },
    onSettled: () => (address ? refresh(address) : undefined)
  });
}

export function useFriendbot(address: string | null) {
  const refresh = useRefreshInvestorReads();
  return useMutation({
    mutationFn: () => {
      if (!address) throw new Error("Connect a wallet first.");
      return fundWithFriendbot(address);
    },
    onSettled: () => (address ? refresh(address) : undefined)
  });
}

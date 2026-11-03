"use client";

import { useQuery } from "@tanstack/react-query";

import { getShareBalance } from "@/features/vault/api/get-share-balance.api";
import { vaultKeys } from "@/features/vault/api/query-keys";

export const useShareBalance = (address: string) =>
  useQuery({
    queryKey: vaultKeys.balance(address),
    queryFn: () => getShareBalance(address),
    enabled: Boolean(address),
    retry: false,
    staleTime: 30000,
    structuralSharing: false
  });

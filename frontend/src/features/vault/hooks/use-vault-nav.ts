"use client";

import { useQuery } from "@tanstack/react-query";

import { getVaultNav } from "@/features/vault/api/get-vault-nav.api";
import { vaultKeys } from "@/features/vault/api/query-keys";

/** `refetchInterval` enables live NAV (unsigned simulation only). */
export const useVaultNav = ({ refetchInterval }: { refetchInterval?: number } = {}) =>
  useQuery({
    queryKey: vaultKeys.nav(),
    queryFn: getVaultNav,
    retry: false,
    staleTime: refetchInterval ?? 30000,
    refetchInterval,
    structuralSharing: false
  });

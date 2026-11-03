"use client";

import { useQuery } from "@tanstack/react-query";

import { getVaultNav } from "@/features/vault/api/get-vault-nav.api";
import { vaultKeys } from "@/features/vault/api/query-keys";

export const useVaultNav = () =>
  useQuery({
    queryKey: vaultKeys.nav(),
    queryFn: getVaultNav,
    retry: false,
    staleTime: 30000,
    structuralSharing: false
  });

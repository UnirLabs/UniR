"use client";

import { useQuery } from "@tanstack/react-query";

import { getVaultConfig } from "@/features/vault/api/get-vault-config.api";
import { vaultKeys } from "@/features/vault/api/query-keys";

export const useVaultConfig = () =>
  useQuery({
    queryKey: vaultKeys.config(),
    queryFn: getVaultConfig,
    retry: false,
    staleTime: 30000,
    structuralSharing: false
  });

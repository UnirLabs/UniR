"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { getNavHistory } from "@/features/vault/api/get-nav-history.api";
import { vaultKeys } from "@/features/vault/api/query-keys";
import type { NavRange } from "@/features/vault/schemas/nav-history.schema";

/** History is optional: on error, callers render an empty chart and keep the live NAV. */
export const useNavHistory = (range: NavRange) =>
  useQuery({
    queryKey: vaultKeys.navHistory(range),
    queryFn: () => getNavHistory(range),
    retry: false,
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
    placeholderData: keepPreviousData,
    structuralSharing: false
  });

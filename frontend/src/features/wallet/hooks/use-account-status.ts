"use client";

import { useQuery } from "@tanstack/react-query";

import { useAuthStore } from "@/stores/auth.store";

import { getAccountStatus } from "@/features/wallet/api/get-account-status.api";
import { walletKeys } from "@/features/wallet/api/query-keys";

export const useAccountStatus = (address: string) => {
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const session = useAuthStore((state) => state.session);

  return useQuery({
    queryKey: walletKeys.accountStatus(address),
    queryFn: ({ signal }) => getAccountStatus(address, signal),
    enabled: hasHydrated && Boolean(session?.accessToken) && Boolean(address)
  });
};

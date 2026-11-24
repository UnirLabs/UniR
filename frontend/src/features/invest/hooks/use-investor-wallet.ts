"use client";

import { useEffect } from "react";

import { useMutation, useQueryClient } from "@tanstack/react-query";

import { connectWallet, disconnectWallet } from "@/lib/stellar-wallet";

import { useAuthStore } from "@/stores/auth.store";
import {
  hydrateInvestorWallet,
  setInvestorAddress,
  useInvestorWalletStore
} from "@/stores/investor-wallet.store";

import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { useLogout } from "@/features/auth/hooks/use-logout";
import { investKeys } from "@/features/invest/api/query-keys";
import { txErrorMessage } from "@/features/invest/lib/tx-errors";
import { assertWalletNetwork } from "@/features/invest/lib/wallet-network";

/**
 * Active investor wallet address. Automatically adopts an existing SEP-10
 * login session while still allowing wallet-only connection without backend auth.
 */
export function useInvestorWallet() {
  const storeAddress = useInvestorWalletStore((state) => state.address);
  const storeHydrated = useInvestorWalletStore((state) => state.hydrated);
  const authHydrated = useAuthStore((state) => state.hasHydrated);
  const session = useAuthStore((state) => state.session);
  const currentUser = useCurrentUser();
  const logoutMutation = useLogout();
  const queryClient = useQueryClient();

  useEffect(() => hydrateInvestorWallet(), []);

  const isSession = Boolean(session?.accessToken);
  const sessionAddress = isSession ? (currentUser.data?.walletAddress ?? null) : null;
  const address = storeAddress ?? sessionAddress;
  const hydrated =
    storeHydrated &&
    authHydrated &&
    (Boolean(storeAddress) || !isSession || !currentUser.isPending);

  useEffect(() => {
    if (storeHydrated && !storeAddress && sessionAddress) {
      setInvestorAddress(sessionAddress);
    }
  }, [storeHydrated, storeAddress, sessionAddress]);

  const connect = useMutation({
    mutationFn: async () => {
      try {
        const connected = await connectWallet();
        await assertWalletNetwork();
        return connected;
      } catch (error) {
        throw new Error(txErrorMessage(error), { cause: error });
      }
    },
    onSuccess: (connected) => setInvestorAddress(connected)
  });

  const disconnect = async () => {
    if (isSession) {
      logoutMutation.mutate();
      return;
    }
    setInvestorAddress(null);
    queryClient.removeQueries({ queryKey: investKeys.all() });
    await disconnectWallet().catch(() => undefined);
  };

  return {
    address,
    hydrated,
    isSession,
    connect,
    disconnect,
    isDisconnecting: logoutMutation.isPending,
    disconnectError: logoutMutation.error
  };
}

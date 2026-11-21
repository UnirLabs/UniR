"use client";

import { useEffect } from "react";

import { useMutation, useQueryClient } from "@tanstack/react-query";

import { connectWallet, disconnectWallet } from "@/lib/stellar-wallet";

import {
  hydrateInvestorWallet,
  setInvestorAddress,
  useInvestorWalletStore
} from "@/stores/investor-wallet.store";

import { investKeys } from "@/features/invest/api/query-keys";
import { txErrorMessage } from "@/features/invest/lib/tx-errors";
import { assertWalletNetwork } from "@/features/invest/lib/wallet-network";

/** Direct wallet connection for investing; independent of the SEP-10 dashboard session. */
export function useInvestorWallet() {
  const address = useInvestorWalletStore((state) => state.address);
  const hydrated = useInvestorWalletStore((state) => state.hydrated);
  const queryClient = useQueryClient();

  useEffect(() => hydrateInvestorWallet(), []);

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
    setInvestorAddress(null);
    queryClient.removeQueries({ queryKey: investKeys.all() });
    await disconnectWallet().catch(() => undefined);
  };

  return { address, hydrated, connect, disconnect };
}

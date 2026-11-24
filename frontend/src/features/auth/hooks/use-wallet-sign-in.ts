"use client";

import { useRouter } from "next/navigation";

import { useMutation, useQueryClient } from "@tanstack/react-query";

import { routes } from "@/config/routes";

import { connectWallet, signTransaction } from "@/lib/stellar-wallet";

import { setAuthSession } from "@/stores/auth.store";
import { setInvestorAddress } from "@/stores/investor-wallet.store";

import { authKeys } from "@/features/auth/api/query-keys";
import { getStellarChallenge, stellarSignIn } from "@/features/auth/api/stellar-auth.api";

export const useWalletSignIn = () => {
  const router = useRouter();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      const address = await connectWallet();
      const challenge = await getStellarChallenge(address);
      const signedTransaction = await signTransaction(
        challenge.transaction,
        challenge.networkPassphrase,
        address
      );

      const session = await stellarSignIn({ transaction: signedTransaction });
      return { session, address };
    },
    onSuccess: async ({ session, address }) => {
      setAuthSession(session);
      setInvestorAddress(address);
      await queryClient.invalidateQueries({ queryKey: authKeys.currentUser() });
      router.push(routes.dashboard.me);
    }
  });
};

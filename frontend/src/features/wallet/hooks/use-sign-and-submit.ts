"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { AppError } from "@/lib/app-error";
import { signTransaction } from "@/lib/stellar-wallet";

import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { walletKeys } from "@/features/wallet/api/query-keys";
import { submitTransaction } from "@/features/wallet/api/submit-transaction.api";
import {
  SignAndSubmitInputSchema,
  type SignAndSubmitInput
} from "@/features/wallet/schemas/wallet.schema";

export const useSignAndSubmit = () => {
  const currentUserQuery = useCurrentUser();
  const queryClient = useQueryClient();
  const walletAddress = currentUserQuery.data?.walletAddress;

  return useMutation({
    mutationKey: walletKeys.signAndSubmit(),
    mutationFn: async (input: SignAndSubmitInput) => {
      const values = SignAndSubmitInputSchema.parse(input);

      if (!walletAddress) {
        throw new AppError("Unable to determine the connected wallet address.");
      }

      const signedTransaction = await signTransaction(
        values.transaction,
        values.networkPassphrase,
        walletAddress
      );

      return submitTransaction({ transaction: signedTransaction });
    },
    onSuccess: async (transaction) => {
      toast.success("Transaction submitted.", {
        description: `Status: ${transaction.status}`,
        action: {
          label: "View transaction",
          onClick: (event) => {
            event.preventDefault();
            window.open(transaction.explorerUrl, "_blank", "noopener,noreferrer");
          }
        }
      });

      await queryClient.invalidateQueries({ queryKey: walletKeys.accounts() });
    }
  });
};

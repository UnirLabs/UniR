"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";

import { fundAccount } from "@/features/wallet/api/fund-account.api";
import { walletKeys } from "@/features/wallet/api/query-keys";

export const useFundAccount = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationKey: walletKeys.fundAccount(),
    mutationFn: fundAccount,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: walletKeys.accounts() });
    }
  });
};

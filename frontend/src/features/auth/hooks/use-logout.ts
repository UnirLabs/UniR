"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";

import { AppError } from "@/lib/app-error";
import { disconnectWallet } from "@/lib/stellar-wallet";

import { clearAuthSessionAfterLogout } from "@/stores/auth.store";

import { logout } from "@/features/auth/api/logout.api";

const clearLocalAuth = async (): Promise<void> => {
  await disconnectWallet();
  clearAuthSessionAfterLogout();
};

export const useLogout = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: logout,
    onSuccess: async () => {
      await clearLocalAuth();
      queryClient.clear();
    },
    onError: async (error) => {
      if (error instanceof AppError && error.status === 401) {
        await clearLocalAuth();
        queryClient.clear();
      }
    }
  });
};

"use client";

import { useMutation } from "@tanstack/react-query";

import { addUsdcTrustline } from "@/features/wallet/api/add-usdc-trustline.api";
import { walletKeys } from "@/features/wallet/api/query-keys";

export const useAddUsdcTrustline = () =>
  useMutation({
    mutationKey: walletKeys.addUsdcTrustline(),
    mutationFn: addUsdcTrustline
  });

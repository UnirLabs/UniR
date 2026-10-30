"use client";

import { useEffect } from "react";

import { useQuery } from "@tanstack/react-query";

import { env } from "@/env";

import { getStellarNetwork } from "@/features/wallet/api/get-network.api";
import { walletKeys } from "@/features/wallet/api/query-keys";

export const useStellarNetwork = () => {
  const query = useQuery({
    queryKey: walletKeys.network(),
    queryFn: ({ signal }) => getStellarNetwork(signal),
    staleTime: Infinity
  });

  useEffect(() => {
    if (query.data && query.data.network !== env.NEXT_PUBLIC_STELLAR_NETWORK) {
      console.warn(
        `Stellar network mismatch: backend is ${query.data.network}, frontend is ${env.NEXT_PUBLIC_STELLAR_NETWORK}.`
      );
    }
  }, [query.data]);

  return query;
};

"use client";

import { useEffect, useState } from "react";

import { useQuery } from "@tanstack/react-query";

import { investKeys } from "@/features/invest/api/query-keys";
import { quoteVaultCall } from "@/features/invest/api/soroban-tx.api";
import {
  decodeAmount,
  decodePayouts,
  depositArgs,
  redeemArgs,
  redeemInKindArgs,
  type VaultMethod
} from "@/features/invest/lib/vault-tx";

/** Debounces a changing amount so typing does not flood simulations. */
function useDebounced<T>(value: T, delayMs = 400): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

async function args(method: VaultMethod, address: string, amount: bigint) {
  if (method === "deposit") return depositArgs(address, amount, 0n);
  if (method === "redeem") return redeemArgs(address, amount, 0n);
  return redeemInKindArgs(address, amount);
}

/** Unsigned simulation of the exact contract call; refreshed every 15 s while open. */
export function useVaultQuote(method: VaultMethod, address: string | null, amount: bigint | null) {
  const debounced = useDebounced(amount);
  return useQuery({
    queryKey: [
      ...investKeys.all(),
      "quote",
      method,
      address ?? "",
      debounced?.toString() ?? ""
    ] as const,
    queryFn: async () => {
      const quote = await quoteVaultCall(
        address!,
        method,
        await args(method, address!, debounced!)
      );
      return {
        ...quote,
        amount: method === "redeem_in_kind" ? null : decodeAmount(quote.returnValue),
        payouts: method === "redeem_in_kind" ? decodePayouts(quote.returnValue) : null
      };
    },
    enabled: Boolean(address && debounced && debounced > 0n && debounced === amount),
    retry: false,
    staleTime: 10_000,
    refetchInterval: 15_000,
    structuralSharing: false
  });
}

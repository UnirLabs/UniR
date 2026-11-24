"use client";

import { useState } from "react";

import { useMutation } from "@tanstack/react-query";
import type { xdr } from "@stellar/stellar-sdk";

import {
  recordActivity,
  updateActivity,
  type ActivityKind
} from "@/stores/investor-activity.store";

import {
  executeVaultCall,
  type TxResult,
  type TxStage
} from "@/features/invest/api/soroban-tx.api";
import {
  INDEXER_LAG_MS,
  useRefreshInvestorReads
} from "@/features/invest/hooks/use-investor-account";
import { txErrorMessage } from "@/features/invest/lib/tx-errors";
import { decodeAmount, decodePayouts, type VaultMethod } from "@/features/invest/lib/vault-tx";

type VaultTxInput = {
  method: VaultMethod;
  buildArgs: () => Promise<xdr.ScVal[]> | xdr.ScVal[];
  amountIn: bigint;
  feeLimit?: bigint;
};
export type VaultTxOutcome = TxResult & {
  method: VaultMethod;
  amountOut?: bigint;
  payouts?: [string, bigint][];
};

export const stageLabels: Record<TxStage, string> = {
  preparing: "Preparing transaction…",
  restoring: "Restoring archived vault data (approve in wallet)…",
  signing: "Approve the transaction in your wallet…",
  submitting: "Submitting to Stellar Testnet…",
  confirming: "Waiting for ledger confirmation…"
};

/** Shared deposit/redeem execution: records the hash before send and decodes the return value. */
export function useVaultTransaction(address: string | null) {
  const [stage, setStage] = useState<TxStage | null>(null);
  const refresh = useRefreshInvestorReads();
  const mutation = useMutation({
    mutationFn: async ({
      method,
      buildArgs,
      amountIn,
      feeLimit
    }: VaultTxInput): Promise<VaultTxOutcome> => {
      if (!address) throw new Error("Connect a wallet first.");
      try {
        const result = await executeVaultCall(address, method, buildArgs, {
          feeLimit,
          onStage: setStage,
          onSubmitted: (hash, purpose) =>
            recordActivity(address, {
              hash,
              kind: (purpose === "restore" ? "restore" : method) as ActivityKind,
              status: "PENDING",
              amountIn: purpose === "main" ? amountIn.toString() : undefined,
              createdAt: Date.now()
            })
        });
        const outcome: VaultTxOutcome = { ...result, method };
        if (result.status === "SUCCESS") {
          if (method === "redeem_in_kind") outcome.payouts = decodePayouts(result.returnValue);
          else outcome.amountOut = decodeAmount(result.returnValue);
        }
        updateActivity(address, result.hash, {
          status: result.status,
          ledger: result.ledger,
          reason: result.reason,
          amountOut: outcome.amountOut?.toString(),
          payouts: outcome.payouts?.map(([token, value]) => [token, value.toString()])
        });
        return outcome;
      } catch (error) {
        throw new Error(txErrorMessage(error), { cause: error });
      } finally {
        setStage(null);
      }
    },
    onSettled: (outcome) => {
      if (!address) return;
      // Backend-indexed reads only see the event after the next ingester poll.
      if (outcome?.status === "SUCCESS") {
        setTimeout(() => void refresh(address), INDEXER_LAG_MS);
      }
      return refresh(address);
    }
  });
  return { ...mutation, stage };
}

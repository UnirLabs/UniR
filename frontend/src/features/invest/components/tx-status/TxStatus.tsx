"use client";

import { Loader2 } from "lucide-react";

import { formatAddress } from "@/lib/format-address";

import { ExplorerLink } from "@/components/shared";
import type { TxStage } from "@/features/invest/api/soroban-tx.api";
import { stageLabels, type VaultTxOutcome } from "@/features/invest/hooks/use-vault-transaction";

export function TxProgress({ stage }: { stage: TxStage | null }) {
  return (
    <p role="status" className="flex items-center gap-2 rounded-lg bg-muted p-3 text-sm">
      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
      {stage ? stageLabels[stage] : "Working…"}
    </p>
  );
}

export function TxLink({ hash }: { hash: string }) {
  return (
    <ExplorerLink type="tx" id={hash} network="TESTNET" title={hash} className="font-mono text-sm">
      {formatAddress(hash)} ↗
    </ExplorerLink>
  );
}

/** Non-success outcomes: never suggest an automatic resend of a recorded hash. */
export function TxOutcomeNotice({ outcome }: { outcome: VaultTxOutcome }) {
  if (outcome.status === "SUCCESS") return null;
  const message =
    outcome.status === "PENDING"
      ? "Submitted, but not confirmed yet. Check the explorer before trying again."
      : outcome.status === "REJECTED"
        ? `The network rejected the transaction${outcome.reason ? ` (${outcome.reason})` : ""}. Nothing changed.`
        : `The transaction failed on-chain${outcome.reason ? ` (${outcome.reason})` : ""}. Nothing changed.`;
  return (
    <div
      role={outcome.status === "PENDING" ? "status" : "alert"}
      className="space-y-1 rounded-lg border p-3 text-sm"
    >
      <p>{message}</p>
      <TxLink hash={outcome.hash} />
    </div>
  );
}

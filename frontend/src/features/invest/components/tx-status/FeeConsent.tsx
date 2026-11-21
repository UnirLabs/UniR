"use client";

import { useId } from "react";

import { formatUnits } from "@/lib/format-units";

import { HARD_FEE_LIMIT_STROOPS, MAX_PREPARED_FEE_STROOPS } from "@/features/invest/lib/vault-tx";

type Props = { estimatedFee?: bigint; accepted: boolean; onChange: (accepted: boolean) => void };

/** True when the simulated fee needs explicit consent before signing. */
export const needsFeeConsent = (estimatedFee?: bigint) =>
  estimatedFee !== undefined && estimatedFee > MAX_PREPARED_FEE_STROOPS;

/** Fee limit to pass to the transaction: 2 XLM by default, 10 XLM only after consent. */
export const feeLimitFor = (accepted: boolean) =>
  accepted ? HARD_FEE_LIMIT_STROOPS : MAX_PREPARED_FEE_STROOPS;

export function FeeConsent({ estimatedFee, accepted, onChange }: Props) {
  const id = useId();
  if (estimatedFee !== undefined && estimatedFee > HARD_FEE_LIMIT_STROOPS) {
    return (
      <p role="alert" className="text-sm text-destructive">
        The estimated network fee ({formatUnits(estimatedFee)} XLM) exceeds the{" "}
        {formatUnits(HARD_FEE_LIMIT_STROOPS)} XLM limit. Try again later.
      </p>
    );
  }
  if (!needsFeeConsent(estimatedFee)) {
    return (
      <p className="text-xs text-muted-foreground">
        Fees above {formatUnits(MAX_PREPARED_FEE_STROOPS)} XLM need your confirmation before
        signing.
      </p>
    );
  }
  return (
    <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 p-3 text-sm">
      <input
        id={id}
        type="checkbox"
        className="mt-0.5 size-4 accent-primary"
        checked={accepted}
        onChange={(event) => onChange(event.target.checked)}
      />
      <label htmlFor={id}>
        This transaction needs about {formatUnits(estimatedFee!)} testnet XLM in network fees
        (Soroban storage rent). I accept fees up to {formatUnits(HARD_FEE_LIMIT_STROOPS)} XLM.
      </label>
    </div>
  );
}

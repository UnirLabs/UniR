"use client";

import { useId, useState } from "react";

import { CheckCircle2 } from "lucide-react";

import { formatUnits } from "@/lib/format-units";

import { Button, Input, Label } from "@/ui";
import { KeeperTracker } from "@/features/invest/components/keeper-tracker/KeeperTracker";
import {
  FeeConsent,
  feeLimitFor,
  needsFeeConsent
} from "@/features/invest/components/tx-status/FeeConsent";
import {
  TxLink,
  TxOutcomeNotice,
  TxProgress
} from "@/features/invest/components/tx-status/TxStatus";
import { useInvestorAccount } from "@/features/invest/hooks/use-investor-account";
import { useVaultQuote } from "@/features/invest/hooks/use-vault-quote";
import { useVaultTransaction } from "@/features/invest/hooks/use-vault-transaction";
import { applySlippage, DEFAULT_SLIPPAGE_BPS, tryParseAmount } from "@/features/invest/lib/amounts";
import { depositArgs } from "@/features/invest/lib/vault-tx";

type Props = { address: string; navPerShare?: bigint; paused?: boolean };

/**
 * Inline USDC → uIDX deposit. Simulates a quote first, applies slippage protection, enforces the
 * fee-consent policy, records the hash before sending and never resends an unknown outcome.
 */
export function DepositForm({ address, navPerShare, paused }: Props) {
  const [input, setInput] = useState("");
  const [feeAccepted, setFeeAccepted] = useState(false);
  const inputId = useId();
  const account = useInvestorAccount(address);
  const tx = useVaultTransaction(address);
  const amount = tryParseAmount(input);
  const usdc = account.data?.usdc;
  const insufficient = amount !== null && usdc !== undefined && amount > usdc.balance;
  const quote = useVaultQuote("deposit", address, insufficient || paused ? null : amount);
  const quotedShares = quote.data?.amount ?? null;
  const minShares = quotedShares !== null ? applySlippage(quotedShares) : null;
  const busy = tx.isPending;
  const outcome = tx.data;
  const minted = outcome?.status === "SUCCESS" ? outcome.amountOut : undefined;
  const feeBlocked = needsFeeConsent(quote.data?.estimatedFee) && !feeAccepted;

  const validation =
    input && amount === null
      ? "Enter a positive USDC amount with up to 7 decimals."
      : usdc && !usdc.exists
        ? "Add the USDC trustline first."
        : insufficient && usdc
          ? `You only have ${formatUnits(usdc.balance)} USDC.`
          : null;

  const submit = () => {
    if (paused || !amount || minShares === null || minShares <= 0n) return;
    tx.mutate({
      method: "deposit",
      amountIn: amount,
      feeLimit: feeLimitFor(feeAccepted),
      // Rebuilt for every simulation: the mock price payload must be fresh.
      buildArgs: () => depositArgs(address, amount, minShares)
    });
  };

  const reset = () => {
    if (busy) return; // Never hide an in-flight signature/submission.
    tx.reset();
    setInput("");
    setFeeAccepted(false);
  };

  if (minted !== undefined && outcome) {
    return (
      <div className="space-y-4" aria-live="polite">
        <div className="flex items-start gap-3 rounded-lg bg-primary/10 p-4">
          <CheckCircle2 className="mt-0.5 size-5 text-primary" aria-hidden="true" />
          <div className="min-w-0 space-y-1">
            <p className="text-sm font-medium">Shares minted</p>
            <p
              className="font-mono text-2xl font-semibold break-all tabular-nums"
              data-testid="minted-shares"
            >
              {formatUnits(minted)} uIDX
            </p>
            <p className="text-sm text-muted-foreground">
              for {formatUnits(amount ?? 0n)} USDC · ledger {outcome.ledger}
            </p>
            <TxLink hash={outcome.hash} />
          </div>
        </div>
        <KeeperTracker txHash={outcome.hash} ledger={outcome.ledger} kind="deposit" />
        <Button variant="outline" className="w-full" onClick={reset}>
          New deposit
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor={inputId}>You pay</Label>
          {usdc && (
            <button
              type="button"
              className="font-mono text-xs text-muted-foreground tabular-nums hover:text-foreground"
              onClick={() => setInput(formatUnits(usdc.balance))}
              disabled={busy || usdc.balance === 0n}
              aria-label={`Use full balance: ${formatUnits(usdc.balance)} USDC`}
            >
              Balance {formatUnits(usdc.balance)} <span className="text-primary">MAX</span>
            </button>
          )}
        </div>
        <div className="relative">
          <Input
            id={inputId}
            inputMode="decimal"
            autoComplete="off"
            placeholder="0.00"
            value={input}
            disabled={busy || paused}
            aria-invalid={Boolean(validation)}
            aria-describedby={`${inputId}-quote`}
            className="h-12 pr-16 font-mono text-lg tabular-nums"
            onChange={(event) => {
              setInput(event.target.value.replace(",", "."));
              // A failed/rejected attempt changed nothing; a PENDING one stays visible.
              if (outcome && outcome.status !== "PENDING") tx.reset();
            }}
          />
          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm font-medium text-muted-foreground">
            USDC
          </span>
        </div>
        {validation && (
          <p role="alert" className="text-sm text-destructive">
            {validation}
          </p>
        )}
      </div>

      <dl
        id={`${inputId}-quote`}
        className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-2 rounded-lg bg-muted/40 p-3 text-sm"
      >
        <dt className="text-muted-foreground">You receive (quote)</dt>
        <dd className="text-right font-mono tabular-nums" aria-live="polite">
          {quote.isFetching && quotedShares === null
            ? "…"
            : quotedShares !== null
              ? `${formatUnits(quotedShares)} uIDX`
              : "—"}
        </dd>
        <dt className="text-muted-foreground">
          Minimum ({DEFAULT_SLIPPAGE_BPS / 100}% protection)
        </dt>
        <dd className="text-right font-mono tabular-nums">
          {minShares !== null ? `${formatUnits(minShares)} uIDX` : "—"}
        </dd>
        <dt className="text-muted-foreground">NAV / share</dt>
        <dd className="text-right font-mono tabular-nums">
          {navPerShare !== undefined ? `${formatUnits(navPerShare)} USDC` : "—"}
        </dd>
        <dt className="text-muted-foreground">Vault fee</dt>
        <dd className="text-right font-mono tabular-nums">0%</dd>
        <dt className="text-muted-foreground">Est. network fee</dt>
        <dd className="text-right font-mono tabular-nums">
          {quote.data ? `${formatUnits(quote.data.estimatedFee)} XLM` : "—"}
        </dd>
      </dl>
      {quote.data?.restoreRequired && (
        <p className="text-sm text-muted-foreground">
          Some vault data is archived; your wallet will first ask you to approve a restore
          transaction.
        </p>
      )}
      {quote.isError && (
        <p role="alert" className="text-sm text-destructive">
          {quote.error.message}
        </p>
      )}
      <FeeConsent
        estimatedFee={quote.data?.estimatedFee}
        accepted={feeAccepted}
        onChange={setFeeAccepted}
      />
      {busy && <TxProgress stage={tx.stage} />}
      {outcome && <TxOutcomeNotice outcome={outcome} />}
      {outcome?.status === "PENDING" && (
        <Button variant="ghost" size="sm" onClick={reset}>
          I&apos;ve checked the explorer — start a new deposit
        </Button>
      )}
      {tx.isError && (
        <p role="alert" className="text-sm text-destructive">
          {tx.error.message}
        </p>
      )}
      <Button
        size="lg"
        className="w-full"
        onClick={submit}
        disabled={
          paused ||
          busy ||
          feeBlocked ||
          Boolean(validation) ||
          minShares === null ||
          minShares <= 0n ||
          quote.isFetching ||
          outcome?.status === "PENDING"
        }
      >
        {busy ? "Depositing…" : "Deposit USDC"}
      </Button>
    </div>
  );
}

"use client";

import { useId, useState } from "react";

import { CheckCircle2 } from "lucide-react";

import { formatUnits } from "@/lib/format-units";

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Input,
  Label
} from "@/ui";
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

export function DepositDialog({ address, navPerShare, paused }: Props) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [feeAccepted, setFeeAccepted] = useState(false);
  const inputId = useId();
  const account = useInvestorAccount(address);
  const tx = useVaultTransaction(address);
  const amount = tryParseAmount(input);
  const usdc = account.data?.usdc;
  const insufficient = amount !== null && usdc !== undefined && amount > usdc.balance;
  const quote = useVaultQuote("deposit", address, insufficient ? null : amount);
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
    if (!amount || minShares === null || minShares <= 0n) return;
    tx.mutate({
      method: "deposit",
      amountIn: amount,
      feeLimit: feeLimitFor(feeAccepted),
      // Rebuilt for every simulation: the mock price payload must be fresh.
      buildArgs: () => depositArgs(address, amount, minShares)
    });
  };

  const onOpenChange = (next: boolean) => {
    if (busy) return; // Never hide an in-flight signature/submission.
    setOpen(next);
    if (!next) {
      tx.reset();
      setInput("");
      setFeeAccepted(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button size="lg" disabled={paused}>
          Deposit USDC
        </Button>
      </DialogTrigger>
      <DialogContent showCloseButton={!busy}>
        <DialogHeader>
          <DialogTitle>{minted !== undefined ? "Shares minted" : "Deposit USDC"}</DialogTitle>
          <DialogDescription>
            One transaction: USDC in, uIDX index shares minted instantly at on-chain NAV.
          </DialogDescription>
        </DialogHeader>

        {minted !== undefined && outcome ? (
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-lg bg-primary/10 p-4">
              <CheckCircle2 className="mt-0.5 size-5 text-primary" aria-hidden="true" />
              <div className="space-y-1">
                <p className="font-mono text-2xl font-semibold" data-testid="minted-shares">
                  {formatUnits(minted)} uIDX
                </p>
                <p className="text-sm text-muted-foreground">
                  for {formatUnits(amount ?? 0n)} USDC · ledger {outcome.ledger}
                </p>
                <TxLink hash={outcome.hash} />
              </div>
            </div>
            <KeeperTracker txHash={outcome.hash} ledger={outcome.ledger} kind="deposit" />
            <DialogFooter>
              <Button onClick={() => onOpenChange(false)}>Done</Button>
            </DialogFooter>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor={inputId}>Amount (USDC)</Label>
                {usdc && (
                  <button
                    type="button"
                    className="text-xs text-primary underline-offset-4 hover:underline"
                    onClick={() => setInput(formatUnits(usdc.balance))}
                    disabled={busy}
                  >
                    Balance: {formatUnits(usdc.balance)}
                  </button>
                )}
              </div>
              <Input
                id={inputId}
                inputMode="decimal"
                autoComplete="off"
                placeholder="0.00"
                value={input}
                disabled={busy}
                aria-invalid={Boolean(validation)}
                onChange={(event) => setInput(event.target.value.replace(",", "."))}
              />
              {validation && (
                <p role="alert" className="text-sm text-destructive">
                  {validation}
                </p>
              )}
            </div>

            <dl className="grid grid-cols-2 gap-3 rounded-lg border p-3 text-sm">
              <dt className="text-muted-foreground">You receive (quote)</dt>
              <dd className="text-right font-mono">
                {quote.isFetching && quotedShares === null
                  ? "…"
                  : quotedShares !== null
                    ? `${formatUnits(quotedShares)} uIDX`
                    : "—"}
              </dd>
              <dt className="text-muted-foreground">
                Minimum ({DEFAULT_SLIPPAGE_BPS / 100}% protection)
              </dt>
              <dd className="text-right font-mono">
                {minShares !== null ? `${formatUnits(minShares)} uIDX` : "—"}
              </dd>
              <dt className="text-muted-foreground">NAV / share</dt>
              <dd className="text-right font-mono">
                {navPerShare !== undefined ? `${formatUnits(navPerShare)} USDC` : "—"}
              </dd>
              <dt className="text-muted-foreground">Est. network fee</dt>
              <dd className="text-right font-mono">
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
            {tx.isError && (
              <p role="alert" className="text-sm text-destructive">
                {tx.error.message}
              </p>
            )}
            <DialogFooter>
              <Button
                onClick={submit}
                disabled={
                  busy ||
                  feeBlocked ||
                  Boolean(validation) ||
                  minShares === null ||
                  minShares <= 0n ||
                  quote.isFetching ||
                  outcome?.status === "PENDING"
                }
              >
                {busy ? "Depositing…" : "Deposit"}
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

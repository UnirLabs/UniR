"use client";

import { useId, useState } from "react";

import { CheckCircle2 } from "lucide-react";

import { contractsConfig } from "@/config/contracts.config";

import { formatUnits } from "@/lib/format-units";
import { cn } from "@/lib/utils";

import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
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
import { useAddTrustlines, useInvestorAccount } from "@/features/invest/hooks/use-investor-account";
import { useVaultQuote } from "@/features/invest/hooks/use-vault-quote";
import { useVaultTransaction } from "@/features/invest/hooks/use-vault-transaction";
import {
  applySlippage,
  DEFAULT_SLIPPAGE_BPS,
  maxSharesForUsdc,
  tryParseAmount
} from "@/features/invest/lib/amounts";
import { redeemArgs, redeemInKindArgs } from "@/features/invest/lib/vault-tx";
import type { getVaultNav } from "@/features/vault/api/get-vault-nav.api";
import { useShareBalance } from "@/features/vault/hooks/use-share-balance";

type Nav = Awaited<ReturnType<typeof getVaultNav>>["nav"];
type Mode = "usdc" | "in_kind";

const assetCode = (token: string) =>
  token === contractsConfig.usdc
    ? "USDC"
    : (contractsConfig.feeds.find((feed) => feed.token === token)?.code ?? "Unknown");

export function RedeemPanel({ address, nav }: { address: string; nav?: Nav }) {
  const [input, setInput] = useState("");
  const [mode, setMode] = useState<Mode>("usdc");
  const [feeAccepted, setFeeAccepted] = useState(false);
  const inputId = useId();
  const balance = useShareBalance(address);
  const account = useInvestorAccount(address);
  const trustlines = useAddTrustlines(address);
  const tx = useVaultTransaction(address);
  const shares = balance.data?.balance ?? 0n;
  const amount = tryParseAmount(input);
  const tooMany = amount !== null && amount > shares;
  const maxViaUsdc = nav ? maxSharesForUsdc(nav.usdc_balance, nav, shares) : 0n;
  const overLiquidity = amount !== null && nav !== undefined && amount > maxViaUsdc;
  const usdcQuote = useVaultQuote(
    "redeem",
    address,
    mode === "usdc" && !tooMany && !overLiquidity ? amount : null
  );
  const kindQuote = useVaultQuote(
    "redeem_in_kind",
    address,
    mode === "in_kind" && !tooMany ? amount : null
  );
  const minUsdc = usdcQuote.data?.amount != null ? applySlippage(usdcQuote.data.amount) : null;
  const payouts = kindQuote.data?.payouts ?? null;
  const missing =
    account.data?.stocks.filter(
      (stock) =>
        !stock.exists && payouts?.some(([token, value]) => token === stock.token && value > 0n)
    ) ?? [];
  const busy = tx.isPending || trustlines.isPending;
  const estimatedFee = (mode === "usdc" ? usdcQuote : kindQuote).data?.estimatedFee;
  const feeLimit = feeLimitFor(feeAccepted);
  const outcome = tx.data;
  const liquidityError =
    overLiquidity || /insufficient idle USDC/i.test(usdcQuote.error?.message ?? "");

  const validation =
    input && amount === null
      ? "Enter a positive uIDX amount with up to 7 decimals."
      : tooMany
        ? `You only have ${formatUnits(shares)} uIDX.`
        : null;

  const submit = () => {
    if (!amount) return;
    if (mode === "usdc") {
      if (minUsdc === null || minUsdc <= 0n) return;
      tx.mutate({
        method: "redeem",
        amountIn: amount,
        feeLimit,
        buildArgs: () => redeemArgs(address, amount, minUsdc)
      });
    } else {
      tx.mutate({
        method: "redeem_in_kind",
        amountIn: amount,
        feeLimit,
        buildArgs: () => redeemInKindArgs(address, amount)
      });
    }
  };

  const canSubmit =
    !busy &&
    !validation &&
    !(needsFeeConsent(estimatedFee) && !feeAccepted) &&
    amount !== null &&
    outcome?.status !== "PENDING" &&
    (mode === "usdc"
      ? minUsdc !== null && minUsdc > 0n && !liquidityError
      : payouts !== null && missing.length === 0);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Redeem</CardTitle>
        <CardDescription>
          Burn uIDX for USDC from the vault&apos;s idle reserve, or opt into the basket assets in
          kind.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div
          role="radiogroup"
          aria-label="Redemption type"
          className="inline-flex rounded-lg border p-1"
        >
          {(
            [
              ["usdc", "USDC"],
              ["in_kind", "In kind"]
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={mode === value}
              disabled={busy}
              onClick={() => {
                setMode(value);
                tx.reset();
              }}
              className={cn(
                "rounded-md px-3 py-1.5 text-sm font-medium",
                mode === value ? "bg-primary text-primary-foreground" : "text-muted-foreground"
              )}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label htmlFor={inputId}>Shares (uIDX)</Label>
            <div className="flex gap-3 text-xs">
              <button
                type="button"
                className="text-primary underline-offset-4 hover:underline"
                disabled={busy}
                onClick={() => setInput(formatUnits(shares))}
              >
                Max: {formatUnits(shares)}
              </button>
              {mode === "usdc" && nav && (
                <button
                  type="button"
                  className="text-primary underline-offset-4 hover:underline"
                  disabled={busy || maxViaUsdc === 0n}
                  onClick={() => setInput(formatUnits(maxViaUsdc))}
                >
                  Max via USDC: {formatUnits(maxViaUsdc)}
                </button>
              )}
            </div>
          </div>
          <Input
            id={inputId}
            inputMode="decimal"
            autoComplete="off"
            placeholder="0.00"
            value={input}
            disabled={busy}
            aria-invalid={Boolean(validation)}
            onChange={(event) => {
              setInput(event.target.value.replace(",", "."));
              tx.reset();
            }}
          />
          {validation && (
            <p role="alert" className="text-sm text-destructive">
              {validation}
            </p>
          )}
        </div>

        {mode === "usdc" ? (
          <>
            {liquidityError && amount !== null && !tooMany ? (
              <div
                role="alert"
                className="space-y-2 rounded-lg border border-amber-500/40 p-3 text-sm"
              >
                <p>
                  This exceeds the vault&apos;s idle USDC ({formatUnits(nav?.usdc_balance ?? 0n)}{" "}
                  USDC). Redeem at most {formatUnits(maxViaUsdc)} uIDX for USDC, or receive your
                  share of every basket asset in kind.
                </p>
                <Button size="sm" variant="outline" onClick={() => setMode("in_kind")}>
                  Redeem in kind instead
                </Button>
              </div>
            ) : (
              <dl className="grid grid-cols-2 gap-3 rounded-lg border p-3 text-sm">
                <dt className="text-muted-foreground">You receive (quote)</dt>
                <dd className="text-right font-mono">
                  {usdcQuote.data?.amount != null
                    ? `${formatUnits(usdcQuote.data.amount)} USDC`
                    : "—"}
                </dd>
                <dt className="text-muted-foreground">
                  Minimum ({DEFAULT_SLIPPAGE_BPS / 100}% protection)
                </dt>
                <dd className="text-right font-mono">
                  {minUsdc !== null ? `${formatUnits(minUsdc)} USDC` : "—"}
                </dd>
              </dl>
            )}
            {usdcQuote.isError && !liquidityError && (
              <p role="alert" className="text-sm text-destructive">
                {usdcQuote.error.message}
              </p>
            )}
          </>
        ) : (
          <>
            <div className="rounded-lg border p-3 text-sm">
              <p className="mb-2 text-muted-foreground">You receive (quote)</p>
              {payouts ? (
                <ul className="space-y-1">
                  {payouts.map(([token, value]) => (
                    <li key={token} className="flex justify-between font-mono">
                      <span>{assetCode(token)}</span>
                      <span>{formatUnits(value)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="font-mono">—</p>
              )}
            </div>
            {missing.length > 0 && (
              <div role="alert" className="space-y-2 rounded-lg border p-3 text-sm">
                <p>
                  In-kind payouts need trustlines for{" "}
                  {missing.map((stock) => stock.code).join(", ")} (0.5 XLM reserve each).
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => trustlines.mutate(missing.map((stock) => stock.asset))}
                >
                  {trustlines.isPending
                    ? "Adding trustlines…"
                    : `Add ${missing.length} trustline(s)`}
                </Button>
              </div>
            )}
            {kindQuote.isError && (
              <p role="alert" className="text-sm text-destructive">
                {kindQuote.error.message}
              </p>
            )}
            {trustlines.isError && (
              <p role="alert" className="text-sm text-destructive">
                {trustlines.error.message}
              </p>
            )}
          </>
        )}

        {amount !== null && estimatedFee !== undefined && (
          <FeeConsent
            estimatedFee={estimatedFee}
            accepted={feeAccepted}
            onChange={setFeeAccepted}
          />
        )}
        {tx.isPending && <TxProgress stage={tx.stage} />}
        {outcome?.status === "SUCCESS" ? (
          <div className="space-y-3">
            <div className="flex items-start gap-3 rounded-lg bg-primary/10 p-4">
              <CheckCircle2 className="mt-0.5 size-5 text-primary" aria-hidden="true" />
              <div className="space-y-1 text-sm">
                {outcome.amountOut !== undefined ? (
                  <p className="font-mono text-xl font-semibold" data-testid="redeemed-usdc">
                    {formatUnits(outcome.amountOut)} USDC received
                  </p>
                ) : (
                  <ul className="font-mono">
                    {outcome.payouts?.map(([token, value]) => (
                      <li key={token}>
                        {formatUnits(value)} {assetCode(token)}
                      </li>
                    ))}
                  </ul>
                )}
                <p className="text-muted-foreground">ledger {outcome.ledger}</p>
                <TxLink hash={outcome.hash} />
              </div>
            </div>
            <KeeperTracker
              txHash={outcome.hash}
              ledger={outcome.ledger}
              kind={outcome.method === "redeem" ? "redeem" : "redeem_in_kind"}
            />
          </div>
        ) : (
          outcome && <TxOutcomeNotice outcome={outcome} />
        )}
        {tx.isError && (
          <p role="alert" className="text-sm text-destructive">
            {tx.error.message}
          </p>
        )}
        <Button onClick={submit} disabled={!canSubmit}>
          {tx.isPending ? "Redeeming…" : mode === "usdc" ? "Redeem for USDC" : "Redeem in kind"}
        </Button>
      </CardContent>
    </Card>
  );
}

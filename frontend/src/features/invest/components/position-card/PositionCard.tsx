"use client";

import { useEffect, useMemo } from "react";

import { AlertTriangle, Info, RefreshCw } from "lucide-react";

import { contractsConfig } from "@/config/contracts.config";

import { formatUnits } from "@/lib/format-units";
import { cn } from "@/lib/utils";

import { loadActivity, useInvestorActivityStore } from "@/stores/investor-activity.store";

import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/ui";
import { DepositDialog } from "@/features/invest/components/deposit-dialog/DepositDialog";
import { useInvestorWallet } from "@/features/invest/hooks/use-investor-wallet";
import { isPortfolioSyncing, usePortfolio } from "@/features/invest/hooks/use-portfolio";
import { formatBps } from "@/features/invest/lib/amounts";
import {
  computePosition,
  formatSignedPercent,
  formatSignedUnits,
  type PositionNavInput
} from "@/features/invest/lib/position";
import { useShareBalance } from "@/features/vault/hooks/use-share-balance";

const assetCode = (token: string) =>
  token === contractsConfig.usdc
    ? "USDC"
    : (contractsConfig.feeds.find((feed) => feed.token === token)?.code ?? "Unknown");

function pnlTone(value: bigint): string {
  if (value > 0n) return "text-emerald-600 dark:text-emerald-400";
  if (value < 0n) return "text-red-600 dark:text-red-400";
  return "text-muted-foreground";
}

function pnlPercentTone(bps: number): string {
  if (bps > 0) return "text-emerald-600 dark:text-emerald-400";
  if (bps < 0) return "text-red-600 dark:text-red-400";
  return "text-muted-foreground";
}

type Props = {
  nav?: PositionNavInput;
  paused: boolean;
};

export function PositionCard({ nav, paused }: Props) {
  const { address, hydrated, connect } = useInvestorWallet();
  const balance = useShareBalance(address ?? "");
  const activities = useInvestorActivityStore((state) =>
    address ? state.byAddress[address] : undefined
  );

  useEffect(() => {
    if (address) loadActivity(address);
  }, [address]);

  const latestActivityLedger = useMemo(() => {
    if (!activities?.length) return null;
    let max: number | null = null;
    for (const item of activities) {
      if (item.kind === "restore" || item.status !== "SUCCESS" || !item.ledger) continue;
      if (max === null || item.ledger > max) max = item.ledger;
    }
    return max;
  }, [activities]);

  const shares = balance.data?.balance;
  const portfolio = usePortfolio(address, {
    onChainShares: shares,
    latestActivityLedger
  });

  const position =
    shares !== undefined
      ? computePosition({
          summary: portfolio.data,
          shares,
          nav
        })
      : null;

  const syncing = isPortfolioSyncing({
    portfolio: portfolio.data,
    onChainShares: shares,
    latestActivityLedger
  });

  const hasHistory =
    portfolio.data !== undefined &&
    (portfolio.data.events.length > 0 ||
      portfolio.data.totalDepositedUsdc > 0n ||
      portfolio.data.totalRedeemedUsdc > 0n ||
      portfolio.data.inKindShares > 0n);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Your position</CardTitle>
        <CardDescription>
          Live share balance, cost basis and profit/loss at current NAV.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {!hydrated ? (
          <p role="status" className="text-sm text-muted-foreground">
            Loading wallet…
          </p>
        ) : !address ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">Connect a wallet to invest.</p>
            <Button onClick={() => connect.mutate()} disabled={connect.isPending}>
              {connect.isPending ? "Connecting…" : "Connect wallet"}
            </Button>
            {connect.error && (
              <p role="alert" className="text-sm text-destructive">
                {connect.error.message}
              </p>
            )}
          </div>
        ) : balance.isError ? (
          <p role="alert" className="text-sm text-destructive">
            {balance.error.message}
          </p>
        ) : !position ? (
          <p role="status" className="text-sm text-muted-foreground">
            Reading shares…
          </p>
        ) : (
          <>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="space-y-1">
                <p
                  className="font-mono text-2xl font-semibold tabular-nums"
                  data-testid="share-balance"
                >
                  {formatUnits(position.shares)} uIDX
                </p>
                {position.currentValueUsdc !== null && (
                  <p className="font-mono text-sm text-muted-foreground tabular-nums">
                    ≈ {formatUnits(position.currentValueUsdc)} USDC
                  </p>
                )}
              </div>
              {position.ownershipBps !== null && (
                <span className="rounded-md bg-muted px-2 py-1 font-mono text-xs text-muted-foreground tabular-nums">
                  {formatBps(position.ownershipBps)} of vault
                </span>
              )}
            </div>

            {portfolio.isPending ? (
              <p role="status" className="text-xs text-muted-foreground">
                Loading cost basis &amp; PnL…
              </p>
            ) : portfolio.isError ? (
              <p role="alert" className="text-xs text-destructive">
                Couldn&apos;t load PnL. {portfolio.error.message}
              </p>
            ) : hasHistory || position.shares > 0n ? (
              <>
                {position.unrealizedPnlUsdc !== null && (
                  <div
                    className="flex flex-wrap items-baseline justify-between gap-2 rounded-lg border bg-muted/30 px-3 py-2.5"
                    data-testid="unrealized-pnl"
                  >
                    <span className="text-xs font-medium text-muted-foreground">
                      Unrealized PnL
                    </span>
                    <span
                      className={cn(
                        "font-mono text-base font-semibold tabular-nums",
                        pnlTone(position.unrealizedPnlUsdc)
                      )}
                    >
                      {formatSignedUnits(position.unrealizedPnlUsdc)} USDC
                      {position.unrealizedPnlBps !== null && (
                        <span className="ml-1.5 text-xs font-medium">
                          ({formatSignedPercent(position.unrealizedPnlBps)})
                        </span>
                      )}
                    </span>
                  </div>
                )}

                <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                  <div>
                    <dt className="text-xs text-muted-foreground">Cost basis</dt>
                    <dd className="mt-0.5 font-mono font-medium tabular-nums">
                      {position.costBasisUsdc !== null
                        ? `${formatUnits(position.costBasisUsdc)} USDC`
                        : "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Realized PnL (USDC)</dt>
                    <dd
                      className={cn(
                        "mt-0.5 font-mono font-medium tabular-nums",
                        position.realizedPnlUsdc !== null
                          ? pnlTone(position.realizedPnlUsdc)
                          : "text-muted-foreground"
                      )}
                      data-testid="realized-pnl"
                    >
                      {position.realizedPnlUsdc !== null
                        ? `${formatSignedUnits(position.realizedPnlUsdc)} USDC`
                        : "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Avg entry NAV / share</dt>
                    <dd className="mt-0.5 font-mono font-medium tabular-nums">
                      {position.avgEntryNav !== null
                        ? `${formatUnits(position.avgEntryNav)} USDC`
                        : "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Current NAV / share</dt>
                    <dd className="mt-0.5 font-mono font-medium tabular-nums">
                      {position.currentNavPerShare !== null ? (
                        <>
                          {formatUnits(position.currentNavPerShare)}
                          {position.navChangeBps !== null && (
                            <span
                              className={cn(
                                "ml-1.5 text-xs",
                                pnlPercentTone(position.navChangeBps)
                              )}
                            >
                              {formatSignedPercent(position.navChangeBps)}
                            </span>
                          )}
                        </>
                      ) : (
                        "—"
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Total deposited</dt>
                    <dd className="mt-0.5 font-mono tabular-nums">
                      {position.totalDepositedUsdc !== null
                        ? `${formatUnits(position.totalDepositedUsdc)} USDC`
                        : "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Total redeemed (USDC)</dt>
                    <dd className="mt-0.5 font-mono tabular-nums">
                      {position.totalRedeemedUsdc !== null
                        ? `${formatUnits(position.totalRedeemedUsdc)} USDC`
                        : "—"}
                    </dd>
                  </div>
                </dl>

                {portfolio.data && portfolio.data.inKindPayouts.length > 0 && (
                  <details className="rounded-lg border px-3 py-2 text-xs">
                    <summary className="cursor-pointer font-medium text-muted-foreground">
                      In-kind payouts ({formatUnits(portfolio.data.inKindShares)} uIDX · not valued
                      in realized PnL)
                    </summary>
                    <ul className="mt-2 space-y-1 border-t pt-2 font-mono">
                      {portfolio.data.inKindPayouts.map((payout) => (
                        <li key={payout.token} className="flex justify-between gap-2">
                          <span className="text-muted-foreground">{assetCode(payout.token)}</span>
                          <span className="tabular-nums">{formatUnits(payout.amount)}</span>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </>
            ) : (
              <p className="text-xs text-muted-foreground">No vault history for this wallet yet.</p>
            )}

            {portfolio.data && !portfolio.data.indexing.enabled && (
              <div
                role="status"
                className="flex items-start gap-2 rounded-lg border border-border/80 bg-muted/40 px-3 py-2 text-xs text-muted-foreground"
              >
                <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {portfolio.data.indexing.indexedThroughLedger !== null
                    ? `PnL is based on index data up to ledger ${portfolio.data.indexing.indexedThroughLedger.toString()}; the indexer is off.`
                    : "PnL history has not been indexed yet; the indexer is off."}
                </span>
              </div>
            )}

            {portfolio.data && (position.sharesMismatch || position.basisIncomplete) && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-xs text-amber-700 dark:text-amber-300"
              >
                {syncing ? (
                  <>
                    <RefreshCw
                      className="mt-0.5 size-3.5 shrink-0 animate-spin"
                      aria-hidden="true"
                    />
                    <span>Syncing transaction history…</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      uIDX was transferred outside the vault, so cost basis may be inaccurate.
                    </span>
                  </>
                )}
              </div>
            )}
          </>
        )}

        {address && (
          <DepositDialog address={address} navPerShare={nav?.nav_per_share} paused={paused} />
        )}
        {paused && (
          <p role="alert" className="text-sm text-destructive">
            The vault is paused. Deposits and USDC redemptions are disabled.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

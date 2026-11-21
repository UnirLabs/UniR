"use client";

import { RefreshCw } from "lucide-react";

import { formatUnits } from "@/lib/format-units";

import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/ui";
import { AccountChecklist } from "@/features/invest/components/account-checklist/AccountChecklist";
import { BasketBreakdown } from "@/features/invest/components/basket-breakdown/BasketBreakdown";
import { DepositDialog } from "@/features/invest/components/deposit-dialog/DepositDialog";
import { RecentActivity } from "@/features/invest/components/recent-activity/RecentActivity";
import { RedeemPanel } from "@/features/invest/components/redeem-panel/RedeemPanel";
import { useExecutionConfig } from "@/features/invest/hooks/use-execution-config";
import { useInvestorWallet } from "@/features/invest/hooks/use-investor-wallet";
import { useNow } from "@/features/invest/hooks/use-now";
import { previewUsdc } from "@/features/invest/lib/amounts";
import { useShareBalance } from "@/features/vault/hooks/use-share-balance";
import { useVaultConfig } from "@/features/vault/hooks/use-vault-config";
import { useVaultNav } from "@/features/vault/hooks/use-vault-nav";

const LIVE_NAV_MS = 15_000;

export function InvestOverview() {
  const nav = useVaultNav({ refetchInterval: LIVE_NAV_MS });
  const config = useVaultConfig();
  const execution = useExecutionConfig();
  const { address } = useInvestorWallet();
  const balance = useShareBalance(address ?? "");
  const now = useNow();
  const data = nav.data;
  const paused = config.data?.config.paused ?? false;
  const shares = balance.data?.balance;
  const ageSeconds = data ? Math.max(0, Math.round((now - data.readAt) / 1000)) : null;

  return (
    <div className="container max-w-6xl space-y-8 py-10 md:py-14">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <p className="text-xs font-semibold tracking-widest text-muted-foreground uppercase">
            uIDX index vault
          </p>
          <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">Invest in one click</h1>
          <p className="max-w-2xl text-muted-foreground">
            Deposit USDC, receive uIDX shares at live on-chain NAV. The Keeper then buys the basket
            for the vault.
          </p>
        </div>
        <Button variant="outline" disabled={nav.isFetching} onClick={() => void nav.refetch()}>
          <RefreshCw className={nav.isFetching ? "animate-spin" : ""} aria-hidden="true" />
          {nav.isFetching ? "Refreshing…" : "Refresh"}
        </Button>
      </div>

      <section aria-label="Live NAV" className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>Net asset value</CardTitle>
            <CardDescription>
              Recomputed every {LIVE_NAV_MS / 1000}s from vault custody and oracle prices.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {nav.isError ? (
              <p role="alert" className="text-sm text-destructive">
                Couldn&apos;t load NAV. {nav.error.message}
              </p>
            ) : !data ? (
              <div role="status" className="animate-pulse rounded-xl bg-muted p-8">
                Calculating NAV…
              </div>
            ) : (
              <>
                <dl className="grid grid-cols-2 gap-5 sm:grid-cols-3">
                  <div className="col-span-2 sm:col-span-1">
                    <dt className="text-xs text-muted-foreground">NAV / share (USDC)</dt>
                    <dd
                      className="mt-2 font-mono text-3xl font-semibold text-primary tabular-nums"
                      data-testid="nav-per-share"
                    >
                      {formatUnits(data.nav.nav_per_share)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Total value (USDC)</dt>
                    <dd className="mt-2 font-mono text-xl font-semibold break-all tabular-nums">
                      {formatUnits(data.nav.total_value)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">uIDX supply</dt>
                    <dd className="mt-2 font-mono text-xl font-semibold break-all tabular-nums">
                      {formatUnits(data.nav.total_supply)}
                    </dd>
                  </div>
                </dl>
                <p className="text-xs text-muted-foreground" aria-live="polite">
                  Ledger {data.ledger} · updated {ageSeconds}s ago
                </p>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Your position</CardTitle>
            <CardDescription>uIDX share balance and its value at current NAV.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {!address ? (
              <p className="text-sm text-muted-foreground">Connect a wallet to invest.</p>
            ) : balance.isError ? (
              <p role="alert" className="text-sm text-destructive">
                {balance.error.message}
              </p>
            ) : shares === undefined ? (
              <p role="status" className="text-sm text-muted-foreground">
                Reading shares…
              </p>
            ) : (
              <div className="space-y-1">
                <p className="font-mono text-2xl font-semibold" data-testid="share-balance">
                  {formatUnits(shares)} uIDX
                </p>
                {data && (
                  <p className="text-sm text-muted-foreground">
                    ≈ {formatUnits(previewUsdc(shares, data.nav))} USDC
                  </p>
                )}
              </div>
            )}
            {address && (
              <DepositDialog
                address={address}
                navPerShare={data?.nav.nav_per_share}
                paused={paused}
              />
            )}
            {paused && (
              <p role="alert" className="text-sm text-destructive">
                The vault is paused. Deposits and USDC redemptions are disabled.
              </p>
            )}
          </CardContent>
        </Card>
      </section>

      {data && <BasketBreakdown data={data} reserveBps={execution.data?.reserve_bps ?? null} />}

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <AccountChecklist />
        {address ? (
          <RedeemPanel address={address} nav={data?.nav} />
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>Redeem</CardTitle>
              <CardDescription>Connect a wallet to redeem uIDX.</CardDescription>
            </CardHeader>
          </Card>
        )}
      </div>

      {address && <RecentActivity address={address} />}
    </div>
  );
}

"use client";

import type { ReactNode } from "react";
import Link from "next/link";

import { AlertTriangle, ArrowRight, Info, RefreshCw, Wallet } from "lucide-react";

import { routes } from "@/config/routes";

import { formatDisplayUnits, formatUnits } from "@/lib/format-units";
import { cn } from "@/lib/utils";

import { Button, Card } from "@/ui";
import { AccountChecklist } from "@/features/invest/components/account-checklist/AccountChecklist";
import { PortfolioValueChart } from "@/features/invest/components/portfolio-value-chart/PortfolioValueChart";
import { RecentActivity } from "@/features/invest/components/recent-activity/RecentActivity";
import { useRefreshInvestorReads } from "@/features/invest/hooks/use-investor-account";
import { useInvestorPosition } from "@/features/invest/hooks/use-investor-position";
import { useInvestorWallet } from "@/features/invest/hooks/use-investor-wallet";
import { formatBps } from "@/features/invest/lib/amounts";
import { formatSignedPercent } from "@/features/invest/lib/position";
import { useVaultNav } from "@/features/vault/hooks/use-vault-nav";
import { assetCodeOf } from "@/features/vault/lib/allocation";

const LIVE_NAV_MS = 15_000;

const tone = (value: bigint | number) =>
  value > 0
    ? "text-emerald-600 dark:text-emerald-400"
    : value < 0
      ? "text-red-600 dark:text-red-400"
      : "text-muted-foreground";

const signed = (value: bigint) => `${value > 0n ? "+" : ""}${formatDisplayUnits(value)}`;

function Tile({
  label,
  value,
  sub,
  valueClassName,
  testId
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  valueClassName?: string;
  testId?: string;
}) {
  return (
    <div className="min-w-0 rounded-xl border bg-card p-4">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd
        className={cn("mt-1 truncate font-mono text-xl font-semibold tabular-nums", valueClassName)}
        data-testid={testId}
      >
        {value}
      </dd>
      {sub && <dd className="mt-0.5 font-mono text-xs break-words text-muted-foreground">{sub}</dd>}
    </div>
  );
}

function ExploreVault({ title, body }: { title: string; body: string }) {
  return (
    <Card className="items-center gap-4 px-6 py-10 text-center">
      <span className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
        <Wallet className="size-5" aria-hidden="true" />
      </span>
      <div className="space-y-1">
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="max-w-md text-sm text-muted-foreground">{body}</p>
      </div>
      <Button asChild size="lg">
        <Link href={routes.vaultDeposit}>
          Explore the uIDX vault <ArrowRight aria-hidden="true" />
        </Link>
      </Button>
    </Card>
  );
}

function Holdings({ address }: { address: string }) {
  const nav = useVaultNav({ refetchInterval: LIVE_NAV_MS });
  const { balance, portfolio, position, syncing, hasHistory } = useInvestorPosition(
    address,
    nav.data?.nav
  );

  if (balance.isError) {
    return (
      <p
        role="alert"
        className="rounded-lg border border-destructive/40 p-4 text-sm text-destructive"
      >
        Couldn&apos;t read your uIDX balance. {balance.error.message}
      </p>
    );
  }
  if (!position || (portfolio.isPending && position.shares === 0n)) {
    return (
      <div role="status" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((key) => (
          <div key={key} className="h-24 animate-pulse rounded-xl bg-muted/60" />
        ))}
        <span className="sr-only">Loading your position…</span>
      </div>
    );
  }
  if (position.shares === 0n && !hasHistory) {
    return (
      <ExploreVault
        title="You don't hold uIDX yet"
        body="Deposit USDC into the vault to receive uIDX shares priced at live on-chain NAV."
      />
    );
  }

  const data = portfolio.data;
  return (
    <div className="space-y-5">
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile
          label="Total value"
          value={
            position.currentValueUsdc !== null
              ? `${formatDisplayUnits(position.currentValueUsdc)}`
              : "—"
          }
          sub={
            <>
              {formatUnits(position.shares)} uIDX
              {position.ownershipBps !== null && ` · ${formatBps(position.ownershipBps)} of vault`}
            </>
          }
          testId="share-balance"
        />
        <Tile
          label="Unrealized PnL"
          value={position.unrealizedPnlUsdc !== null ? signed(position.unrealizedPnlUsdc) : "—"}
          valueClassName={
            position.unrealizedPnlUsdc !== null ? tone(position.unrealizedPnlUsdc) : undefined
          }
          sub={
            position.unrealizedPnlBps !== null
              ? formatSignedPercent(position.unrealizedPnlBps)
              : undefined
          }
          testId="unrealized-pnl"
        />
        <Tile
          label="Realized PnL"
          value={position.realizedPnlUsdc !== null ? signed(position.realizedPnlUsdc) : "—"}
          valueClassName={
            position.realizedPnlUsdc !== null ? tone(position.realizedPnlUsdc) : undefined
          }
          sub={
            position.totalRedeemedUsdc !== null
              ? `${formatDisplayUnits(position.totalRedeemedUsdc)} redeemed`
              : undefined
          }
          testId="realized-pnl"
        />
        <Tile
          label="Cost basis"
          value={position.costBasisUsdc !== null ? formatDisplayUnits(position.costBasisUsdc) : "—"}
          sub={
            position.avgEntryNav !== null ? (
              <>
                avg entry {formatDisplayUnits(position.avgEntryNav)}
                {position.navChangeBps !== null && (
                  <span className={cn("ml-1", tone(position.navChangeBps))}>
                    {formatSignedPercent(position.navChangeBps)}
                  </span>
                )}
              </>
            ) : undefined
          }
        />
      </dl>
      <p className="-mt-2 text-xs text-muted-foreground">
        Amounts in USDC at live NAV
        {nav.data ? ` (${formatDisplayUnits(nav.data.nav.nav_per_share)} per uIDX)` : ""}.
      </p>

      {portfolio.isError && (
        <p role="alert" className="text-sm text-destructive">
          Couldn&apos;t load cost basis &amp; PnL. {portfolio.error.message}
        </p>
      )}
      {data && !data.indexing.enabled && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-xs text-muted-foreground"
        >
          <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          <span>
            {data.indexing.indexedThroughLedger !== null
              ? `PnL is based on index data up to ledger ${data.indexing.indexedThroughLedger.toString()}; the indexer is off.`
              : "PnL history has not been indexed yet; the indexer is off."}
          </span>
        </div>
      )}
      {data && (position.sharesMismatch || position.basisIncomplete) && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-xs text-amber-700 dark:text-amber-300"
        >
          {syncing ? (
            <>
              <RefreshCw className="mt-0.5 size-3.5 shrink-0 animate-spin" aria-hidden="true" />
              <span>Syncing transaction history…</span>
            </>
          ) : (
            <>
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              <span>uIDX was transferred outside the vault, so cost basis may be inaccurate.</span>
            </>
          )}
        </div>
      )}

      {data && (
        <PortfolioValueChart
          events={data.events}
          live={
            nav.data ? { t: nav.data.readAt, navPerShare: nav.data.nav.nav_per_share } : undefined
          }
        />
      )}

      {data && data.inKindPayouts.length > 0 && (
        <details className="rounded-lg border px-3 py-2 text-xs">
          <summary className="cursor-pointer font-medium text-muted-foreground">
            In-kind payouts ({formatUnits(data.inKindShares)} uIDX · not valued in realized PnL)
          </summary>
          <ul className="mt-2 space-y-1 border-t pt-2 font-mono">
            {data.inKindPayouts.map((payout) => (
              <li key={payout.token} className="flex justify-between gap-2">
                <span className="text-muted-foreground">{assetCodeOf(payout.token)}</span>
                <span className="tabular-nums">{formatUnits(payout.amount)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

export function PortfolioOverview() {
  const { address, hydrated, connect } = useInvestorWallet();
  const refreshReads = useRefreshInvestorReads();

  return (
    <div className="container max-w-6xl space-y-8 py-8 md:py-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1.5">
          <p className="text-xs font-semibold tracking-widest text-muted-foreground uppercase">
            uIDX index vault
          </p>
          <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">Your portfolio</h1>
          <p className="max-w-2xl text-muted-foreground">
            Value, cost basis and profit/loss of your uIDX shares at live NAV.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {address && (
            <Button
              variant="ghost"
              size="icon"
              aria-label="Refresh portfolio"
              onClick={() => void refreshReads(address)}
            >
              <RefreshCw aria-hidden="true" />
            </Button>
          )}
          {address && (
            <>
              <Button asChild variant="outline">
                <Link href={routes.vaultRedeem}>Redeem</Link>
              </Button>
              <Button asChild>
                <Link href={routes.vaultDeposit}>Deposit more</Link>
              </Button>
            </>
          )}
        </div>
      </div>

      {!hydrated ? (
        <div role="status" className="h-40 animate-pulse rounded-xl bg-muted/60">
          <span className="sr-only">Loading wallet…</span>
        </div>
      ) : !address ? (
        <Card className="items-center gap-4 px-6 py-10 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Wallet className="size-5" aria-hidden="true" />
          </span>
          <div className="space-y-1">
            <h2 className="text-lg font-semibold">Connect a wallet to see your portfolio</h2>
            <p className="max-w-md text-sm text-muted-foreground">
              Varial (formerly Freighter) or another Stellar wallet on Testnet. No sign-in needed.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <Button size="lg" onClick={() => connect.mutate()} disabled={connect.isPending}>
              {connect.isPending ? "Connecting…" : "Connect wallet"}
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link href={routes.vault}>Explore the uIDX vault</Link>
            </Button>
          </div>
          {connect.error && (
            <p role="alert" className="text-sm text-destructive">
              {connect.error.message}
            </p>
          )}
        </Card>
      ) : (
        <>
          <Holdings address={address} />
          <div className="grid items-start gap-6 lg:grid-cols-2">
            <AccountChecklist />
            <RecentActivity address={address} />
          </div>
        </>
      )}
    </div>
  );
}

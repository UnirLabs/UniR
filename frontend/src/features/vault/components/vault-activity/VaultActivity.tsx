"use client";

import { useState } from "react";

import { ArrowDownLeft, ArrowUpRight, Loader2, Repeat2 } from "lucide-react";

import { formatAddress } from "@/lib/format-address";
import { formatDisplayUnits, formatUnits } from "@/lib/format-units";
import { cn } from "@/lib/utils";

import { ExplorerLink } from "@/components/shared";
import { Button } from "@/ui";
import { useVaultActivity, type ActivityFilter } from "@/features/vault/hooks/use-vault-activity";
import type { FeedEntry } from "@/features/vault/lib/activity-feed";
import { assetCodeOf } from "@/features/vault/lib/allocation";
import { VaultActivityType } from "@/features/vault/schemas/vault-activity.schema";

const filters: [ActivityFilter, string][] = [
  ["all", "All"],
  ["deposits", "Deposits"],
  ["redeems", "Redeems"],
  ["rebalances", "Rebalances"]
];

const timeFormat = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit"
});

const CONFIRMED = 3;
const FAILED_STATUSES = new Set([4, 5]);
const CANCELLED = 6;

function When({ t }: { t: number | null }) {
  if (t === null) return <span className="text-muted-foreground">—</span>;
  return (
    <time dateTime={new Date(t).toISOString()} className="text-muted-foreground">
      {timeFormat.format(t)}
    </time>
  );
}

function VaultEventRow({ entry }: { entry: Extract<FeedEntry, { kind: "vault" }> }) {
  const { item } = entry;
  const deposit = item.type === VaultActivityType.DEPOSIT;
  const inKind = item.type === VaultActivityType.REDEEM_IN_KIND;
  const Icon = deposit ? ArrowDownLeft : ArrowUpRight;
  const usdc = item.usdcAmount !== null ? `${formatDisplayUnits(item.usdcAmount)} USDC` : null;
  const shares = `${formatUnits(item.shares)} uIDX`;
  return (
    <li className="flex items-start gap-3 py-3">
      <span
        className={cn(
          "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full",
          deposit
            ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
            : "bg-gold/10 text-gold-ink"
        )}
        aria-hidden="true"
      >
        <Icon className="size-4" />
      </span>
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-sm">
          <span className="font-medium">
            {deposit ? "Deposit" : inKind ? "Redeem in kind" : "Redeem"}
          </span>
          <span className="font-mono text-xs tabular-nums sm:text-sm">
            {deposit ? `${usdc ?? "—"} → ${shares}` : `${shares} → ${usdc ?? "basket assets"}`}
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-3 text-xs">
          <span className="flex items-center gap-2">
            <ExplorerLink
              type={item.investor.startsWith("C") ? "contract" : "account"}
              id={item.investor}
              network="TESTNET"
              title={item.investor}
              aria-label={`Investor ${item.investor} on Stellar Expert`}
              className="font-mono"
            >
              {formatAddress(item.investor)}
            </ExplorerLink>
            <When t={entry.t} />
          </span>
          {item.txHash && (
            <ExplorerLink
              type="tx"
              id={item.txHash}
              network="TESTNET"
              title={item.txHash}
              aria-label={`Transaction ${item.txHash} on Stellar Expert`}
              className="font-mono"
            >
              {formatAddress(item.txHash)} ↗
            </ExplorerLink>
          )}
        </div>
      </div>
    </li>
  );
}

function RebalanceRow({ entry }: { entry: Extract<FeedEntry, { kind: "rebalance" }> }) {
  const buy = entry.side.toUpperCase() === "BUY";
  const active = entry.legs.filter((leg) => leg.status !== CANCELLED);
  const confirmed = active.filter((leg) => leg.status === CONFIRMED).length;
  const failed = entry.legs.some((leg) => FAILED_STATUSES.has(leg.status));
  const usdcTotal = entry.legs.reduce(
    (sum, leg) =>
      sum + (buy ? leg.amountIn : leg.status === CONFIRMED ? (leg.amountOut ?? 0n) : 0n),
    0n
  );
  const status = failed
    ? "Needs attention"
    : confirmed === active.length
      ? active.length > 0
        ? "Settled"
        : "Cancelled"
      : `Executing ${confirmed}/${active.length}`;
  return (
    <li className="flex items-start gap-3 py-3">
      <span
        className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"
        aria-hidden="true"
      >
        <Repeat2 className="size-4" />
      </span>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-sm">
          <span className="font-medium">Keeper {buy ? "buy" : "sell"}</span>
          {usdcTotal > 0n && (
            <span className="font-mono text-xs tabular-nums sm:text-sm">
              {buy ? "" : "≈ "}
              {formatDisplayUnits(usdcTotal)} USDC
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
          <span className="flex flex-wrap items-center gap-1.5">
            {entry.legs.map((leg) => {
              const code = assetCodeOf(buy ? leg.tokenOut : leg.tokenIn);
              return leg.txHash ? (
                <ExplorerLink
                  key={leg.intentId}
                  type="tx"
                  id={leg.txHash}
                  network="TESTNET"
                  title={`${leg.sideLabel} ${code}: ${leg.statusLabel}`}
                  aria-label={`${leg.sideLabel} ${code} swap ${leg.txHash} on Stellar Expert`}
                  className="rounded border px-1.5 py-0.5 font-mono text-[11px] text-foreground hover:no-underline"
                >
                  {code}
                </ExplorerLink>
              ) : (
                <span
                  key={leg.intentId}
                  title={leg.statusLabel}
                  className="rounded border border-dashed px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground"
                >
                  {code}
                </span>
              );
            })}
            <When t={entry.t} />
          </span>
          <span
            className={cn(
              "font-medium",
              failed ? "text-destructive" : confirmed === active.length ? "" : "text-gold-ink"
            )}
          >
            {status}
          </span>
        </div>
      </div>
    </li>
  );
}

/** Public vault activity: deposits/redeems from the indexer merged with Keeper rebalancing. */
export function VaultActivity() {
  const [filter, setFilter] = useState<ActivityFilter>("all");
  const feed = useVaultActivity(filter);
  return (
    <div className="space-y-4">
      <div role="radiogroup" aria-label="Activity filter" className="flex flex-wrap gap-2">
        {filters.map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={filter === value}
            onClick={() => setFilter(value)}
            className={cn(
              "rounded-full border px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
              filter === value
                ? "border-primary bg-primary text-primary-foreground"
                : "text-muted-foreground hover:border-primary/40 hover:text-foreground"
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {feed.isPending ? (
        <div role="status" className="space-y-2">
          {[0, 1, 2].map((key) => (
            <div key={key} className="h-14 animate-pulse rounded-lg bg-muted/60" />
          ))}
          <span className="sr-only">Loading activity…</span>
        </div>
      ) : feed.isError ? (
        <div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
          Activity is unavailable right now.{" "}
          <button
            type="button"
            className="text-primary underline-offset-4 hover:underline"
            onClick={() => void feed.refetch()}
          >
            Retry
          </button>
        </div>
      ) : feed.entries.length === 0 ? (
        <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
          No activity yet.
        </p>
      ) : (
        <>
          {feed.partialError && (
            <p role="status" className="text-xs text-muted-foreground">
              Some activity (e.g. Keeper rebalancing) couldn&apos;t be loaded.
            </p>
          )}
          <ul className="divide-y" aria-busy={feed.isFetching}>
            {feed.entries.map((entry) =>
              entry.kind === "vault" ? (
                <VaultEventRow key={entry.id} entry={entry} />
              ) : (
                <RebalanceRow key={entry.id} entry={entry} />
              )
            )}
          </ul>
          {feed.hasNext && (
            <div className="flex justify-center">
              <Button
                variant="outline"
                size="sm"
                disabled={feed.isFetching}
                onClick={feed.loadMore}
              >
                {feed.isFetching && <Loader2 className="animate-spin" aria-hidden="true" />}
                {feed.isFetching ? "Loading…" : "Load more"}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

"use client";

import { formatDisplayUnits, formatUnits } from "@/lib/format-units";
import { cn } from "@/lib/utils";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/ui";
import { formatBps } from "@/features/invest/lib/amounts";
import { Allocation } from "@/features/vault/components/allocation/Allocation";
import { HoldingsTable } from "@/features/vault/components/holdings/HoldingsTable";
import type { useVaultConfig } from "@/features/vault/hooks/use-vault-config";
import type { useVaultNav } from "@/features/vault/hooks/use-vault-nav";
import { allocationRows, assetCodeOf } from "@/features/vault/lib/allocation";

type NavQuery = ReturnType<typeof useVaultNav>;
type ConfigQuery = ReturnType<typeof useVaultConfig>;

function NavPlaceholder({ nav }: { nav: NavQuery }) {
  return nav.isError ? (
    <p role="alert" className="text-sm text-destructive">
      Couldn&apos;t load holdings. {nav.error.message}
    </p>
  ) : (
    <div role="status" className="space-y-3">
      {[0, 1, 2, 3, 4].map((key) => (
        <div key={key} className="h-6 animate-pulse rounded bg-muted/60" />
      ))}
      <span className="sr-only">Calculating NAV…</span>
    </div>
  );
}

function OracleCaption({ data }: { data: NonNullable<NavQuery["data"]> }) {
  const fallback = data.priceSource === "fallback";
  const caption = fallback
    ? "Live quote unavailable — oracle using the $100 fallback price."
    : data.priceSource === "fixed"
      ? "Oracle in fixed $100 test mode."
      : data.priceStale
        ? "Prices anchored to Yahoo Finance (stale cached quote)."
        : "Prices anchored to Yahoo Finance (delayed).";
  return (
    <p className="text-xs text-muted-foreground">
      Valued on-chain at ledger {data.ledger} · {new Date(data.readAt).toLocaleTimeString()} ·{" "}
      <span
        className={cn(
          (fallback || data.priceStale) && "font-medium text-amber-600 dark:text-amber-400"
        )}
      >
        {caption}
      </span>
    </p>
  );
}

export function VaultOverviewTab({
  nav,
  config,
  reserveBps
}: {
  nav: NavQuery;
  config: ConfigQuery;
  reserveBps: number | null;
}) {
  const data = nav.data;
  const constituents = config.data?.constituents ?? data?.constituents ?? [];
  const codes = constituents.map((item) => assetCodeOf(item.token));
  const equalWeight =
    constituents.length > 0 &&
    constituents.every((c) => c.weight_bps === constituents[0]!.weight_bps);
  return (
    <div className="grid gap-5 md:grid-cols-2">
      <Card className="gap-5 md:col-span-2">
        <CardHeader>
          <CardTitle>Allocation</CardTitle>
          <CardDescription>
            Live vault custody against target weights. The marker shows each target.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {data ? (
            <Allocation rows={allocationRows(data.nav, data.constituents, reserveBps)} />
          ) : (
            <NavPlaceholder nav={nav} />
          )}
        </CardContent>
      </Card>

      <Card className="gap-4">
        <CardHeader>
          <CardTitle>Strategy</CardTitle>
          <CardDescription>
            {equalWeight ? "Equal-weight" : "Weighted"} tokenized equity basket
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-relaxed text-muted-foreground">
          <p>
            uIDX gives you one token for a basket of{" "}
            {codes.length > 0 ? codes.join(", ") : "tokenized equities"}
            {equalWeight && constituents[0]
              ? `, each targeting ${formatBps(constituents[0].weight_bps)} of the stock allocation`
              : ""}
            .
          </p>
          <p>
            After deposits, the Keeper buys the basket for the vault and keeps
            {reserveBps !== null ? ` a ${formatBps(reserveBps)}` : " a"} USDC reserve for instant
            redemptions. After redemptions it sells to refill the reserve.
          </p>
          <p>No management or performance fee. Redeem for USDC or in kind at any time.</p>
        </CardContent>
      </Card>

      <Card className="gap-4">
        <CardHeader>
          <CardTitle>How NAV works</CardTitle>
          <CardDescription>Priced on-chain, every read</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <ol className="list-decimal space-y-1.5 pl-4 leading-relaxed text-muted-foreground">
            <li>Vault NAV = idle USDC + each basket holding × its oracle price.</li>
            <li>NAV per share = NAV ÷ uIDX supply.</li>
            <li>Deposits mint and redemptions burn uIDX at that NAV per share.</li>
          </ol>
          {data && (
            <dl className="grid grid-cols-3 gap-3 border-t pt-3">
              {(
                [
                  ["Total value", formatDisplayUnits(data.nav.total_value)],
                  ["Idle USDC", formatDisplayUnits(data.nav.usdc_balance)],
                  ["uIDX supply", formatUnits(data.nav.total_supply)]
                ] as const
              ).map(([label, value]) => (
                <div key={label} className="min-w-0">
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className="mt-0.5 truncate font-mono text-sm font-semibold tabular-nums">
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export function VaultHoldingsTab({
  nav,
  reserveBps
}: {
  nav: NavQuery;
  reserveBps: number | null;
}) {
  const data = nav.data;
  if (!data) return <NavPlaceholder nav={nav} />;
  return (
    <div className="space-y-3">
      <HoldingsTable
        rows={allocationRows(data.nav, data.constituents, reserveBps)}
        totalValue={data.nav.total_value}
      />
      {data.nav.total_supply === 0n && (
        <p className="rounded-lg bg-muted p-3 text-sm">No shares outstanding yet.</p>
      )}
      <OracleCaption data={data} />
    </div>
  );
}

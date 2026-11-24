"use client";

import type { ReactNode } from "react";

import { Info } from "lucide-react";

import { formatDisplayUnits } from "@/lib/format-units";
import { cn } from "@/lib/utils";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/ui";
import { formatBps } from "@/features/invest/lib/amounts";
import { trendTone } from "@/features/vault/lib/chart-format";

type Props = {
  apyBps: number | null | undefined;
  apyWindowDays: number | null | undefined;
  tvl: bigint | undefined;
  depositors: number | undefined;
  reserveBps: number | null | undefined;
};

function Stat({
  label,
  hint,
  children,
  className
}: {
  label: string;
  hint?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("min-w-0 space-y-1", className)}>
      <dt className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
        {label}
        {hint && (
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                className="rounded-full text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                aria-label={`About ${label}`}
              >
                <Info className="size-3.5" aria-hidden="true" />
              </button>
            </TooltipTrigger>
            <TooltipContent side="top" sideOffset={6} className="max-w-64">
              {hint}
            </TooltipContent>
          </Tooltip>
        )}
      </dt>
      <dd className="truncate font-mono text-lg font-semibold tabular-nums md:text-xl">
        {children}
      </dd>
    </div>
  );
}

const Dash = () => <span className="text-muted-foreground">—</span>;

/** Headline vault metrics (DeFi-style). APY = annualized NAV/share return, not a yield. */
export function VaultStats({ apyBps, apyWindowDays, tvl, depositors, reserveBps }: Props) {
  const apyHint =
    apyWindowDays != null
      ? `Annualized NAV/share return over the last ${apyWindowDays} days. Equity prices, not yield; past performance ≠ future.`
      : "Annualized NAV/share return. Shown once the vault has 7 days of history. Equity prices, not yield; past performance ≠ future.";
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-5 rounded-xl border bg-card p-4 sm:grid-cols-3 md:p-5 lg:grid-cols-5">
      <Stat label="APY" hint={apyHint} className="col-span-2 sm:col-span-1">
        {apyBps != null ? (
          <span className={trendTone[apyBps > 0 ? "up" : apyBps < 0 ? "down" : "flat"]}>
            {formatBps(apyBps)}
          </span>
        ) : (
          <Dash />
        )}
      </Stat>
      <Stat label="TVL" hint="Total vault value (USDC reserve + basket at oracle prices), live.">
        {tvl !== undefined ? `$${formatDisplayUnits(tvl)}` : <Dash />}
      </Stat>
      <Stat label="Depositors" hint="Wallets currently holding uIDX from vault deposits.">
        {depositors !== undefined ? depositors.toLocaleString() : <Dash />}
      </Stat>
      <Stat label="Fee" hint="The vault charges no management or performance fee.">
        0%
      </Stat>
      <Stat
        label="Reserve"
        hint="Share of NAV the Keeper keeps as idle USDC for instant redemptions."
      >
        {reserveBps != null ? formatBps(reserveBps).replace(/\.00%$/, "%") : <Dash />}
      </Stat>
    </dl>
  );
}

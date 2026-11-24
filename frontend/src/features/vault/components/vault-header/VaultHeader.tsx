import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";

import { formatDisplayUnits } from "@/lib/format-units";
import { cn } from "@/lib/utils";

import { BrandMark } from "@/components/shared";
import { formatSignedPercent } from "@/features/invest/lib/position";
import { trendTone } from "@/features/vault/lib/chart-format";
import { trendOf } from "@/features/vault/lib/nav-series";

type Props = {
  /** Displayed NAV/share (hovered point, or the latest/live value). */
  value: bigint | null;
  change: { abs: bigint; bps: number | null } | null;
  /** "past month", or the hovered point's date. */
  caption: string;
  hovering: boolean;
  paused?: boolean;
  isLoading: boolean;
};

const icons = { up: ArrowUpRight, down: ArrowDownRight, flat: Minus } as const;

export function VaultHeader({ value, change, caption, hovering, paused, isLoading }: Props) {
  const trend = change ? trendOf(change.abs) : "flat";
  const Icon = icons[trend];
  return (
    <header className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <BrandMark size="md" />
        <div className="min-w-0">
          <h1 className="text-xl leading-tight font-semibold tracking-tight md:text-2xl">
            UniR Equity Index
          </h1>
          <p className="text-xs text-muted-foreground">Tokenized equity basket on Stellar</p>
        </div>
        <span className="rounded-md border px-2 py-0.5 font-mono text-xs font-semibold">uIDX</span>
        {paused !== undefined && (
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium",
              paused
                ? "bg-destructive/10 text-destructive"
                : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "size-1.5 rounded-full",
                paused ? "bg-destructive" : "animate-pulse bg-emerald-500"
              )}
            />
            {paused ? "Paused" : "Active"}
          </span>
        )}
      </div>

      <div>
        <p className="text-xs font-medium text-muted-foreground">NAV per share</p>
        <p
          className="mt-1 flex flex-wrap items-baseline gap-x-2 font-mono text-4xl font-semibold tracking-tight tabular-nums md:text-5xl"
          aria-live={hovering ? "off" : "polite"}
          aria-atomic="true"
          data-testid="nav-per-share"
        >
          {value !== null ? (
            formatDisplayUnits(value)
          ) : (
            <span
              className={cn("text-muted-foreground", isLoading && "animate-pulse")}
              aria-label={isLoading ? "Loading NAV" : "NAV unavailable"}
            >
              —
            </span>
          )}
          <span className="font-sans text-base font-medium text-muted-foreground">USDC</span>
        </p>
        <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          {change && (
            <span
              className={cn(
                "inline-flex items-center gap-0.5 font-mono font-semibold tabular-nums",
                trendTone[trend]
              )}
            >
              <Icon className="size-4" aria-hidden="true" />
              {change.bps !== null ? formatSignedPercent(change.bps) : "—"}
              <span className="ml-1 font-medium">
                ({change.abs > 0n ? "+" : ""}
                {formatDisplayUnits(change.abs)})
              </span>
            </span>
          )}
          <span className="text-muted-foreground">{caption}</span>
        </p>
      </div>
    </header>
  );
}

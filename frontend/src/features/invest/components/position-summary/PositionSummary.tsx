"use client";

import Link from "next/link";

import { ArrowRight } from "lucide-react";

import { routes } from "@/config/routes";

import { formatDisplayUnits, formatUnits } from "@/lib/format-units";
import { cn } from "@/lib/utils";

import { useInvestorPosition } from "@/features/invest/hooks/use-investor-position";
import { formatSignedPercent, type PositionNavInput } from "@/features/invest/lib/position";

const tone = (value: bigint) =>
  value > 0n
    ? "text-emerald-600 dark:text-emerald-400"
    : value < 0n
      ? "text-red-600 dark:text-red-400"
      : "text-muted-foreground";

/** Compact "Your position" strip under the trade form; details live on /portfolio. */
export function PositionSummary({ address, nav }: { address: string; nav?: PositionNavInput }) {
  const { position, balance } = useInvestorPosition(address, nav);
  return (
    <section aria-label="Your position" className="space-y-3 border-t pt-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
          Your position
        </h3>
        <Link
          href={routes.portfolio}
          className="inline-flex items-center gap-1 text-xs font-medium text-primary underline-offset-4 hover:underline"
        >
          View portfolio <ArrowRight className="size-3" aria-hidden="true" />
        </Link>
      </div>
      {balance.isError ? (
        <p role="alert" className="text-xs text-destructive">
          Couldn&apos;t read your shares. {balance.error.message}
        </p>
      ) : !position ? (
        <div role="status" className="h-10 animate-pulse rounded-md bg-muted/60">
          <span className="sr-only">Reading shares…</span>
        </div>
      ) : (
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
          <div className="min-w-0">
            <p
              className="font-mono text-lg font-semibold break-all tabular-nums"
              data-testid="share-balance"
            >
              {formatUnits(position.shares)} uIDX
            </p>
            {position.currentValueUsdc !== null && (
              <p className="font-mono text-xs text-muted-foreground tabular-nums">
                ≈ {formatDisplayUnits(position.currentValueUsdc)} USDC
              </p>
            )}
          </div>
          {position.unrealizedPnlUsdc !== null && position.shares > 0n && (
            <p
              className={cn(
                "font-mono text-sm font-semibold tabular-nums",
                tone(position.unrealizedPnlUsdc)
              )}
            >
              <span className="sr-only">Unrealized profit or loss: </span>
              {position.unrealizedPnlUsdc > 0n ? "+" : ""}
              {formatDisplayUnits(position.unrealizedPnlUsdc)}
              {position.unrealizedPnlBps !== null &&
                ` (${formatSignedPercent(position.unrealizedPnlBps)})`}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

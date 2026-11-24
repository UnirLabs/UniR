"use client";

import { cn } from "@/lib/utils";

import { NAV_RANGES, type NavRange } from "@/features/vault/schemas/nav-history.schema";

type Props = {
  value: NavRange;
  onChange: (range: NavRange) => void;
  label?: string;
  className?: string;
};

/** Segmented 1D/1W/1M/3M/ALL range selector shared by the vault and portfolio charts. */
export function RangeTabs({ value, onChange, label = "Chart range", className }: Props) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn("inline-flex items-center gap-0.5 rounded-lg bg-muted/60 p-0.5", className)}
    >
      {NAV_RANGES.map((range) => (
        <button
          key={range}
          type="button"
          role="radio"
          aria-checked={value === range}
          onClick={() => onChange(range)}
          className={cn(
            "min-w-11 rounded-md px-2.5 py-1.5 font-mono text-xs font-semibold tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
            value === range
              ? "bg-background text-foreground shadow-sm dark:bg-input/40"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          {range}
        </button>
      ))}
    </div>
  );
}

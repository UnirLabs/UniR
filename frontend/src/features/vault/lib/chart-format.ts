import type { Trend } from "@/features/vault/lib/nav-series";
import type { NavRange } from "@/features/vault/schemas/nav-history.schema";

export const rangeLabels: Record<NavRange, string> = {
  "1D": "past day",
  "1W": "past week",
  "1M": "past month",
  "3M": "past 3 months",
  ALL: "all time"
};

const withTime = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit"
});
const dateOnly = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  year: "numeric"
});
const timeOnly = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const dayMonth = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

/** Header/tooltip label for a hovered point. */
export const formatPointDate = (t: number, range: NavRange): string =>
  (range === "3M" || range === "ALL" ? dateOnly : withTime).format(t);

/** Compact x-axis tick. */
export const formatAxisTick = (t: number, range: NavRange): string =>
  (range === "1D" ? timeOnly : dayMonth).format(t);

/** Stroke/fill colors (CSS values) for a series trend. */
export const trendColor: Record<Trend, string> = {
  up: "var(--chart-up)",
  down: "var(--chart-down)",
  flat: "var(--muted-foreground)"
};

/** Text tone for a signed delta. */
export const trendTone: Record<Trend, string> = {
  up: "text-emerald-600 dark:text-emerald-400",
  down: "text-red-600 dark:text-red-400",
  flat: "text-muted-foreground"
};

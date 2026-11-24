"use client";

import { useId, useMemo, useState } from "react";

import { LineChart } from "lucide-react";
import { Area, ComposedChart, Line, XAxis, YAxis } from "recharts";

import { formatDisplayUnits } from "@/lib/format-units";
import { cn } from "@/lib/utils";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ChartContainer,
  ChartTooltip,
  type ChartConfig
} from "@/ui";
import { formatSignedPercent } from "@/features/invest/lib/position";
import { buildValueHistory, rangeGain, type ValueEvent } from "@/features/invest/lib/value-history";
import { RangeTabs } from "@/features/vault/components/nav-chart/RangeTabs";
import { useNavHistory } from "@/features/vault/hooks/use-nav-history";
import {
  formatAxisTick,
  formatPointDate,
  rangeLabels,
  trendColor,
  trendTone
} from "@/features/vault/lib/chart-format";
import { plotValue, trendOf, withLivePoint } from "@/features/vault/lib/nav-series";
import type { NavRange } from "@/features/vault/schemas/nav-history.schema";

const chartConfig = {
  value: { label: "Value" },
  invested: { label: "Net invested" }
} satisfies ChartConfig;

type Props = {
  events: ValueEvent[];
  live?: { t: number; navPerShare: bigint };
};

/** "Your value over time": shares held × NAV/share, with the net-invested (cost basis) line. */
export function PortfolioValueChart({ events, live }: Props) {
  const [range, setRange] = useState<NavRange>("1M");
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const history = useNavHistory(range);
  const gradientId = `value-fill-${useId().replace(/:/g, "")}`;

  const points = useMemo(() => {
    const samples = withLivePoint(
      history.data?.points.map((point) => ({ t: point.t, nav: point.navPerShare })) ?? [],
      live ? { t: live.t, nav: live.navPerShare } : null
    );
    return buildValueHistory(events, samples);
  }, [events, history.data, live]);
  const data = useMemo(
    () =>
      points.map((point) => ({
        t: point.t,
        value: plotValue(point.value),
        invested: plotValue(point.invested),
        point
      })),
    [points]
  );

  const first = points[0];
  const last = points[points.length - 1];
  const hovered = hoverIndex !== null ? points[hoverIndex] : undefined;
  const shown = hovered ?? last;
  // Investment gain (deposits/redemptions inside the range excluded), not the raw value change.
  const change = first && shown && points.length > 1 ? rangeGain(first, shown) : null;
  const trend = first && last && points.length > 1 ? trendOf(rangeGain(first, last).abs) : "flat";
  const color = trendColor[trend];

  return (
    <Card className="gap-4">
      <CardHeader>
        <CardTitle>Your value over time</CardTitle>
        <CardDescription>
          uIDX held × NAV per share, against what you put in (net of redemptions).
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p
              className="font-mono text-2xl font-semibold tabular-nums"
              aria-live={hovered ? "off" : "polite"}
            >
              {shown ? `${formatDisplayUnits(shown.value)} USDC` : "—"}
            </p>
            <p className="flex flex-wrap items-center gap-x-2 text-xs">
              {change && (
                <span
                  className={cn(
                    "font-mono font-semibold tabular-nums",
                    trendTone[trendOf(change.abs)]
                  )}
                >
                  {change.abs > 0n ? "+" : ""}
                  {formatDisplayUnits(change.abs)}
                  {change.bps !== null && ` (${formatSignedPercent(change.bps)})`}
                </span>
              )}
              <span className="text-muted-foreground">
                {change && (change.abs < 0n ? "loss " : "gain ")}
                {hovered
                  ? `${change ? "to " : ""}${formatPointDate(hovered.t, range)}`
                  : rangeLabels[range]}
              </span>
              {shown && (
                <span className="text-muted-foreground">
                  · invested {formatDisplayUnits(shown.invested)}
                </span>
              )}
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs text-muted-foreground" aria-hidden="true">
            <span className="flex items-center gap-1.5">
              <span className="h-0.5 w-4 rounded" style={{ background: color }} /> Value
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-4 border-t-2 border-dashed border-muted-foreground" /> Net invested
            </span>
          </div>
        </div>

        <div className="h-52 w-full sm:h-60">
          {history.isPending && data.length < 2 ? (
            <div
              role="status"
              className="flex h-full animate-pulse items-center justify-center rounded-xl bg-muted/50 text-sm text-muted-foreground"
            >
              Loading value history…
            </div>
          ) : data.length < 2 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed p-4 text-center">
              <LineChart className="size-6 text-muted-foreground" aria-hidden="true" />
              <p className="text-sm font-medium">
                {history.isError ? "Value history unavailable" : "Not enough history yet"}
              </p>
              <p className="max-w-xs text-xs text-muted-foreground">
                {history.isError
                  ? "The history service is offline. Your current value above is live."
                  : `Nothing to chart for the ${rangeLabels[range]} yet. Try a longer range.`}
              </p>
            </div>
          ) : (
            <ChartContainer config={chartConfig} className="aspect-auto h-full w-full">
              <ComposedChart
                data={data}
                margin={{ top: 8, right: 4, bottom: 0, left: 4 }}
                onMouseMove={(state) =>
                  setHoverIndex(
                    state.isTooltipActive && state.activeTooltipIndex != null
                      ? Number(state.activeTooltipIndex)
                      : null
                  )
                }
                onMouseLeave={() => setHoverIndex(null)}
              >
                <defs>
                  <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={color} stopOpacity={0.28} />
                    <stop offset="95%" stopColor={color} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <XAxis
                  dataKey="t"
                  type="number"
                  scale="time"
                  domain={["dataMin", "dataMax"]}
                  tickLine={false}
                  axisLine={false}
                  minTickGap={56}
                  tickMargin={8}
                  tickFormatter={(value: number) => formatAxisTick(value, range)}
                />
                <YAxis hide domain={["auto", "auto"]} />
                <ChartTooltip
                  cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }}
                  content={({ active, payload }) => {
                    const row = payload?.[0]?.payload as (typeof data)[number] | undefined;
                    if (!active || !row) return null;
                    return (
                      <div className="space-y-0.5 rounded-md border bg-background/95 px-2 py-1 text-xs shadow-sm">
                        <p className="text-muted-foreground">{formatPointDate(row.t, range)}</p>
                        <p className="font-mono tabular-nums">
                          Value <b>{formatDisplayUnits(row.point.value)}</b>
                        </p>
                        <p className="font-mono text-muted-foreground tabular-nums">
                          Invested {formatDisplayUnits(row.point.invested)}
                        </p>
                      </div>
                    );
                  }}
                />
                <Area
                  dataKey="value"
                  type="monotone"
                  stroke={color}
                  strokeWidth={2}
                  fill={`url(#${gradientId})`}
                  isAnimationActive={false}
                  activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--background)", fill: color }}
                />
                <Line
                  dataKey="invested"
                  type="stepAfter"
                  stroke="var(--muted-foreground)"
                  strokeWidth={1.5}
                  strokeDasharray="4 4"
                  dot={false}
                  activeDot={false}
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ChartContainer>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <RangeTabs
            value={range}
            onChange={(next) => {
              setHoverIndex(null);
              setRange(next);
            }}
            label="Value chart range"
          />
          <p className="text-[11px] text-muted-foreground">
            Approximate: event times come from the indexer.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

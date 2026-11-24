"use client";

import { useId, useMemo } from "react";

import { LineChart } from "lucide-react";
import { Area, AreaChart, ReferenceDot, XAxis, YAxis } from "recharts";

import { formatDisplayUnits } from "@/lib/format-units";

import { ChartContainer, ChartTooltip, type ChartConfig } from "@/ui";
import { RangeTabs } from "@/features/vault/components/nav-chart/RangeTabs";
import {
  formatAxisTick,
  formatPointDate,
  rangeLabels,
  trendColor
} from "@/features/vault/lib/chart-format";
import { plotValue, type NavSample, type Trend } from "@/features/vault/lib/nav-series";
import type { NavRange } from "@/features/vault/schemas/nav-history.schema";

const chartConfig = { value: { label: "NAV / share" } } satisfies ChartConfig;

type Props = {
  series: NavSample[];
  range: NavRange;
  onRangeChange: (range: NavRange) => void;
  trend: Trend;
  onHover: (index: number | null) => void;
  loading: boolean;
  unavailable: boolean;
};

/** NAV/share area chart. Hover reports the point index so the header can follow the crosshair. */
export function NavChart({
  series,
  range,
  onRangeChange,
  trend,
  onHover,
  loading,
  unavailable
}: Props) {
  const gradientId = `nav-fill-${useId().replace(/:/g, "")}`;
  const color = trendColor[trend];
  const data = useMemo(
    () => series.map((point) => ({ t: point.t, value: plotValue(point.nav), nav: point.nav })),
    [series]
  );
  const domain = useMemo(() => {
    if (data.length === 0) return [0, 1];
    let min = Infinity;
    let max = -Infinity;
    for (const point of data) {
      min = Math.min(min, point.value);
      max = Math.max(max, point.value);
    }
    const pad = (max - min || max * 0.01 || 1) * 0.12;
    return [min - pad, max + pad];
  }, [data]);
  const last = data[data.length - 1];

  return (
    <section aria-label="NAV per share chart" className="space-y-3">
      <div className="relative h-56 w-full sm:h-64 lg:h-72">
        {loading && data.length < 2 ? (
          <div
            role="status"
            className="flex h-full animate-pulse items-center justify-center rounded-xl bg-muted/50 text-sm text-muted-foreground"
          >
            Loading price history…
          </div>
        ) : data.length < 2 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed text-center">
            <LineChart className="size-6 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm font-medium">
              {unavailable ? "Price history unavailable" : "Not enough history yet"}
            </p>
            <p className="max-w-xs text-xs text-muted-foreground">
              {unavailable
                ? "The history service is offline. Live NAV above keeps updating from the chain."
                : `No NAV snapshots for the ${rangeLabels[range]} yet. Try a longer range.`}
            </p>
          </div>
        ) : (
          <ChartContainer config={chartConfig} className="aspect-auto h-full w-full">
            <AreaChart
              data={data}
              margin={{ top: 8, right: 4, bottom: 0, left: 4 }}
              onMouseMove={(state) =>
                onHover(
                  state.isTooltipActive && state.activeTooltipIndex != null
                    ? Number(state.activeTooltipIndex)
                    : null
                )
              }
              onMouseLeave={() => onHover(null)}
            >
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={color} stopOpacity={0.32} />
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
              <YAxis hide domain={domain} />
              <ChartTooltip
                cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }}
                content={({ active, payload }) => {
                  const point = payload?.[0]?.payload as (typeof data)[number] | undefined;
                  if (!active || !point) return null;
                  return (
                    <div className="rounded-md border bg-background/95 px-2 py-1 text-xs shadow-sm">
                      <span className="font-mono font-semibold tabular-nums">
                        {formatDisplayUnits(point.nav)}
                      </span>{" "}
                      <span className="text-muted-foreground">
                        {formatPointDate(point.t, range)}
                      </span>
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
              {last && (
                <ReferenceDot
                  x={last.t}
                  y={last.value}
                  r={3.5}
                  fill={color}
                  stroke="var(--background)"
                  strokeWidth={2}
                  ifOverflow="visible"
                />
              )}
            </AreaChart>
          </ChartContainer>
        )}
      </div>
      <RangeTabs value={range} onChange={onRangeChange} label="NAV chart range" />
    </section>
  );
}

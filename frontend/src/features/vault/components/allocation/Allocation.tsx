import { formatDisplayUnits } from "@/lib/format-units";
import { cn } from "@/lib/utils";

import { formatBps } from "@/features/invest/lib/amounts";
import type { AllocationRow } from "@/features/vault/lib/allocation";

const barColors = ["bg-chart-2", "bg-chart-1", "bg-chart-3", "bg-chart-5", "bg-chart-4"];

/** Actual custody weight per asset with a marker at its target weight. */
export function Allocation({ rows }: { rows: AllocationRow[] }) {
  return (
    <ul className="space-y-4" aria-label="Allocation, actual versus target">
      {rows.map((row, index) => {
        const actual = Math.min(100, row.actualBps / 100);
        const target = row.targetBps !== null ? Math.min(100, row.targetBps / 100) : null;
        return (
          <li key={row.key} className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="flex min-w-0 items-baseline gap-2">
                <span className="font-semibold">{row.code}</span>
                <span className="truncate text-xs text-muted-foreground">{row.name}</span>
              </span>
              <span className="shrink-0 font-mono text-xs tabular-nums">
                <span className="font-semibold">{formatBps(row.actualBps)}</span>
                <span className="text-muted-foreground">
                  {" "}
                  / {row.targetBps !== null ? formatBps(row.targetBps) : "—"} target
                </span>
              </span>
            </div>
            <div
              className="relative h-2 rounded-full bg-muted"
              role="img"
              aria-label={`${row.code}: ${formatBps(row.actualBps)} actual${
                row.targetBps !== null ? `, ${formatBps(row.targetBps)} target` : ""
              }, ${formatDisplayUnits(row.value)} USDC`}
            >
              <div
                className={cn("h-full rounded-full", barColors[index % barColors.length])}
                style={{ width: `${actual}%` }}
              />
              {target !== null && (
                <span
                  aria-hidden="true"
                  className="absolute -top-1 h-4 w-0.5 rounded-full bg-foreground/70"
                  style={{ left: `calc(${target}% - 1px)` }}
                />
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

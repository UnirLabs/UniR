import { formatDisplayUnits, formatPrice, formatUnits } from "@/lib/format-units";

import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/ui";
import { formatBps } from "@/features/invest/lib/amounts";
import type { AllocationRow } from "@/features/vault/lib/allocation";

/** Actual vault custody valued on-chain at oracle prices, against the target allocation. */
export function HoldingsTable({ rows, totalValue }: { rows: AllocationRow[]; totalValue: bigint }) {
  return (
    <div className="min-w-0 overflow-x-auto rounded-xl border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="pl-4">Asset</TableHead>
            <TableHead className="text-right">Balance</TableHead>
            <TableHead className="text-right">Price (USD)</TableHead>
            <TableHead className="text-right">Value (USDC)</TableHead>
            <TableHead>Actual</TableHead>
            <TableHead className="pr-4 text-right">Target</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.key}>
              <TableCell className="pl-4">
                <span className="block font-semibold">{row.code}</span>
                <span className="block text-xs text-muted-foreground">{row.name}</span>
              </TableCell>
              <TableCell className="text-right font-mono tabular-nums">
                {formatUnits(row.balance, row.decimals)}
              </TableCell>
              <TableCell className="text-right font-mono tabular-nums">
                {row.price ? formatPrice(row.price.price, row.price.exponent) : "1"}
              </TableCell>
              <TableCell className="text-right font-mono tabular-nums">
                {formatDisplayUnits(row.value)}
              </TableCell>
              <TableCell>
                <div className="flex min-w-28 items-center gap-2">
                  <div
                    className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"
                    aria-hidden="true"
                  >
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{ width: `${Math.min(100, row.actualBps / 100)}%` }}
                    />
                  </div>
                  <span className="font-mono text-xs tabular-nums">{formatBps(row.actualBps)}</span>
                </div>
              </TableCell>
              <TableCell className="pr-4 text-right font-mono text-xs tabular-nums">
                {row.targetBps !== null ? formatBps(row.targetBps) : "—"}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TableFooter>
          <TableRow>
            <TableCell className="pl-4 font-semibold" colSpan={3}>
              Total NAV
            </TableCell>
            <TableCell className="text-right font-mono font-semibold tabular-nums">
              {formatDisplayUnits(totalValue)}
            </TableCell>
            <TableCell colSpan={2} />
          </TableRow>
        </TableFooter>
      </Table>
    </div>
  );
}

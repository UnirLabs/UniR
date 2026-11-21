import { contractsConfig } from "@/config/contracts.config";

import { formatPrice, formatUnits } from "@/lib/format-units";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "@/ui";
import { formatBps, weightBps } from "@/features/invest/lib/amounts";
import type { getVaultNav } from "@/features/vault/api/get-vault-nav.api";

type NavData = Awaited<ReturnType<typeof getVaultNav>>;
type Props = { data: NavData; reserveBps: number | null };

/** Actual custody weights versus the basket target (stocks share NAV after the USDC reserve). */
export function BasketBreakdown({ data: { nav, constituents }, reserveBps }: Props) {
  const reserve = reserveBps ?? 0;
  const rows = [
    {
      key: "usdc",
      code: "USDC reserve",
      balance: nav.usdc_balance,
      decimals: 7,
      price: "1",
      value: nav.usdc_balance,
      target: reserveBps
    },
    ...nav.holdings.map((holding) => {
      const constituent = constituents.find((item) => item.token === holding.token);
      return {
        key: holding.token,
        code: contractsConfig.feeds.find((feed) => feed.token === holding.token)?.code ?? "Unknown",
        balance: holding.balance,
        decimals: constituent?.decimals ?? 7,
        price: formatPrice(holding.price, holding.exponent),
        value: holding.value,
        target: constituent ? (constituent.weight_bps * (10_000 - reserve)) / 10_000 : null
      };
    })
  ];
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>Basket constituents</CardTitle>
        <CardDescription>
          Actual vault custody valued on-chain, against the target allocation.
        </CardDescription>
      </CardHeader>
      <CardContent className="min-w-0 overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Asset</TableHead>
              <TableHead>Balance</TableHead>
              <TableHead>Price (USD)</TableHead>
              <TableHead>Value (USDC)</TableHead>
              <TableHead>Actual</TableHead>
              <TableHead>Target</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => {
              const actual = weightBps(row.value, nav.total_value);
              return (
                <TableRow key={row.key}>
                  <TableCell className="font-semibold">{row.code}</TableCell>
                  <TableCell className="font-mono">
                    {formatUnits(row.balance, row.decimals)}
                  </TableCell>
                  <TableCell className="font-mono">{row.price}</TableCell>
                  <TableCell className="font-mono">{formatUnits(row.value)}</TableCell>
                  <TableCell>
                    <div className="flex min-w-28 items-center gap-2">
                      <div
                        className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"
                        aria-hidden="true"
                      >
                        <div
                          className="h-full rounded-full bg-primary"
                          style={{ width: `${Math.min(100, actual / 100)}%` }}
                        />
                      </div>
                      <span className="font-mono text-xs tabular-nums">{formatBps(actual)}</span>
                    </div>
                  </TableCell>
                  <TableCell className="font-mono text-xs">
                    {row.target !== null ? formatBps(row.target) : "—"}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

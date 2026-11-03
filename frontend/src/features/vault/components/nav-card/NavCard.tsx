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
import type { getVaultNav } from "@/features/vault/api/get-vault-nav.api";

type Props = { data: Awaited<ReturnType<typeof getVaultNav>> };
export function NavCard({ data: { nav, constituents, ledger, readAt } }: Props) {
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>On-chain NAV · mock prices</CardTitle>
        <CardDescription>
          Actual custody balances valued by the contract with fabricated prices. Unsigned
          simulation, no transaction submitted.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <dl className="grid grid-cols-2 gap-5 lg:grid-cols-4">
          {[
            ["Total value (USDC)", formatUnits(nav.total_value)],
            ["Idle USDC", formatUnits(nav.usdc_balance)],
            ["uIDX supply", formatUnits(nav.total_supply)],
            ["NAV / share (USDC)", formatUnits(nav.nav_per_share)]
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="mt-2 font-mono text-xl font-semibold break-all tabular-nums">
                {value}
              </dd>
            </div>
          ))}
        </dl>
        {nav.total_supply === 0n && (
          <p className="rounded-lg bg-muted p-3 text-sm">
            No outstanding shares. Residual assets and the reserved virtual share can make NAV/share
            differ from $1 after the last exit. This is not an investable quote.
          </p>
        )}
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Mock asset</TableHead>
              <TableHead>Custody balance</TableHead>
              <TableHead>Mock price (USD)</TableHead>
              <TableHead>Value (USDC)</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {nav.holdings.map((holding) => (
              <TableRow key={holding.token}>
                <TableCell className="font-semibold">
                  {contractsConfig.feeds.find((feed) => feed.token === holding.token)?.code ??
                    "Unknown"}
                </TableCell>
                <TableCell className="font-mono">
                  {formatUnits(
                    holding.balance,
                    constituents.find((item) => item.token === holding.token)?.decimals ?? 7
                  )}
                </TableCell>
                <TableCell className="font-mono">
                  {formatPrice(holding.price, holding.exponent)}
                </TableCell>
                <TableCell className="font-mono">{formatUnits(holding.value)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <div className="space-y-1 text-xs text-muted-foreground">
          <p>
            Last read: {new Date(readAt).toISOString()} · Ledger {ledger}
          </p>
          <p>
            Mock payload timestamp: {new Date(Number(nav.price_timestamp_us / 1000n)).toISOString()}
          </p>
          <p>
            USDC is valued at $1. NAV uses custody balances, not target weights. Values use exact
            integer precision.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

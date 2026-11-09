import { contractsConfig } from "@/config/contracts.config";

import { formatPrice, formatUnits } from "@/lib/format-units";
import { cn } from "@/lib/utils";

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
export function NavCard({ data: { nav, constituents, readAt } }: Props) {
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>Net asset value</CardTitle>
        <CardDescription>Vault holdings valued on-chain at current oracle prices.</CardDescription>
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
              <dd
                className={cn(
                  "mt-2 font-mono text-xl font-semibold break-all tabular-nums",
                  label === "NAV / share (USDC)" && "text-primary"
                )}
              >
                {value}
              </dd>
            </div>
          ))}
        </dl>
        {nav.total_supply === 0n && (
          <p className="rounded-lg bg-muted p-3 text-sm">No shares outstanding yet.</p>
        )}
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Asset</TableHead>
              <TableHead>Balance</TableHead>
              <TableHead>Price (USD)</TableHead>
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
        <p className="text-xs text-muted-foreground">
          Updated {new Date(readAt).toLocaleTimeString()}
        </p>
      </CardContent>
    </Card>
  );
}

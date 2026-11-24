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
export function NavCard({ data: { nav, constituents, readAt, priceSource, priceStale } }: Props) {
  const isFallback = priceSource === "fallback";
  const showWarning = isFallback || priceStale;
  const oracleCaption = isFallback
    ? "Testnet mock oracle — live quote unavailable, using $100 fallback."
    : priceSource === "fixed"
      ? "Testnet mock oracle — fixed $100 test mode."
      : priceStale
        ? "Testnet mock oracle — anchored to Yahoo Finance (stale cached quote)."
        : "Testnet mock oracle — anchored to Yahoo Finance (delayed).";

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
        <div className="space-y-1.5">
          <p className="text-xs text-muted-foreground">
            Updated {new Date(readAt).toLocaleTimeString()} ·{" "}
            <span className={cn(showWarning && "font-medium text-amber-600 dark:text-amber-400")}>
              {oracleCaption}
            </span>
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

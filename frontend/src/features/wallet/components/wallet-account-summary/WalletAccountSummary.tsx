"use client";

import type { ReactElement } from "react";

import { CircleCheck, ExternalLink, RefreshCw, WalletCards } from "lucide-react";

import { formatAddress } from "@/lib/format-address";
import { cn } from "@/lib/utils";

import { ExplorerLink } from "@/components/shared";
import { Button, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/ui";
import type {
  StellarAccountStatus,
  StellarNetworkResponse
} from "@/features/wallet/schemas/wallet.schema";

type WalletAccountSummaryProps = Readonly<{
  account: StellarAccountStatus;
  address: string;
  network: StellarNetworkResponse;
  isRefreshing: boolean;
  onRefresh: () => void;
}>;

const getReadinessLabel = (account: StellarAccountStatus): string => {
  if (account.exists && account.canReceiveUsdc) {
    return "Ready";
  }

  if (!account.exists) {
    return "Account not funded";
  }

  if (!account.usdc.hasTrustline) {
    return "USDC trustline required";
  }

  return "USDC not ready";
};

export function WalletAccountSummary({
  account,
  address,
  network,
  isRefreshing,
  onRefresh
}: WalletAccountSummaryProps): ReactElement {
  const isReady = account.exists && account.canReceiveUsdc;

  return (
    <>
      <CardHeader>
        <div className="flex items-start gap-3">
          <div className="rounded-lg bg-primary/10 p-2 text-primary">
            <WalletCards className="size-5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <CardTitle>Wallet status</CardTitle>
            <CardDescription>
              {network.network === "TESTNET" ? "Stellar Testnet" : "Stellar Public Network"}
            </CardDescription>
          </div>
        </div>
        <CardAction>
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label="Refresh wallet status"
            onClick={onRefresh}
            disabled={isRefreshing}
          >
            <RefreshCw className={cn(isRefreshing && "animate-spin")} aria-hidden="true" />
          </Button>
        </CardAction>
      </CardHeader>

      <CardContent className="space-y-6">
        <div className="flex flex-col gap-3 rounded-lg border bg-muted/20 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 space-y-1">
            <div className="text-sm font-medium text-muted-foreground">Address</div>
            <code className="block text-sm break-all">{formatAddress(address, 8)}</code>
          </div>
          <ExplorerLink
            type="account"
            id={address}
            className="shrink-0"
            aria-label="View account in Stellar Explorer"
          >
            <span className="inline-flex items-center gap-1.5">
              View account <ExternalLink className="size-3.5" aria-hidden="true" />
            </span>
          </ExplorerLink>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-lg border p-4">
            <div className="text-sm font-medium text-muted-foreground">XLM balance</div>
            <div className="mt-2 text-2xl font-semibold">{account.xlm?.balance ?? "0"} XLM</div>
          </div>
          <div className="rounded-lg border p-4">
            <div className="text-sm font-medium text-muted-foreground">USDC balance</div>
            <div className="mt-2 text-2xl font-semibold">{account.usdc.balance} USDC</div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium",
              isReady
                ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
                : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200"
            )}
          >
            {isReady && <CircleCheck className="size-4" aria-hidden="true" />}
            {getReadinessLabel(account)}
          </span>
          <span className="text-sm text-muted-foreground">
            {account.usdc.hasTrustline ? "USDC trustline active" : "USDC trustline not configured"}
          </span>
        </div>
      </CardContent>
    </>
  );
}

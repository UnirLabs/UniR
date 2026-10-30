"use client";

import type { ReactElement } from "react";

import { Card, CardDescription, CardHeader, CardTitle } from "@/ui";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { WalletAccountSummary } from "@/features/wallet/components/wallet-account-summary/WalletAccountSummary";
import { WalletStatusActions } from "@/features/wallet/components/wallet-status-actions/WalletStatusActions";
import { useAccountStatus } from "@/features/wallet/hooks/use-account-status";
import { useStellarNetwork } from "@/features/wallet/hooks/use-stellar-network";

const getErrorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : "Something went wrong. Please try again.";

export function WalletStatusCard(): ReactElement | null {
  const userQuery = useCurrentUser();
  const networkQuery = useStellarNetwork();
  const address = userQuery.data?.walletAddress ?? "";
  const accountQuery = useAccountStatus(address);
  const isAccountPending = Boolean(address) && accountQuery.isPending;

  if (userQuery.isPending || networkQuery.isPending || isAccountPending) {
    return <div className="h-[32rem] animate-pulse rounded-2xl bg-muted" aria-hidden="true" />;
  }

  const queryError = userQuery.error ?? networkQuery.error ?? accountQuery.error;

  if (queryError) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Wallet</CardTitle>
          <CardDescription>{getErrorMessage(queryError)}</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const user = userQuery.data;
  const network = networkQuery.data;
  const account = accountQuery.data;

  if (!user || !network || !account) {
    return null;
  }

  return (
    <section className="space-y-6">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">Wallet</h1>
        <p className="text-sm text-muted-foreground">
          Stellar account and testnet asset readiness.
        </p>
      </div>

      <Card>
        <WalletAccountSummary
          account={account}
          address={user.walletAddress}
          network={network}
          isRefreshing={accountQuery.isFetching}
          onRefresh={() => void accountQuery.refetch()}
        />
        <WalletStatusActions account={account} network={network} />
      </Card>
    </section>
  );
}

"use client";

import { formatAddress } from "@/lib/format-address";
import { formatUnits } from "@/lib/format-units";

import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/ui";
import { useInvestorWallet } from "@/features/invest/hooks/use-investor-wallet";
import { useShareBalance } from "@/features/vault/hooks/use-share-balance";

export function PositionCard() {
  const { address, hydrated, connect } = useInvestorWallet();
  const balance = useShareBalance(address ?? "");
  return (
    <Card>
      <CardHeader>
        <CardTitle>Your position</CardTitle>
        <CardDescription>Your uIDX share balance.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {!hydrated ? (
          <p role="status">Loading wallet…</p>
        ) : !address ? (
          <>
            <Button variant="outline" disabled={connect.isPending} onClick={() => connect.mutate()}>
              {connect.isPending ? "Connecting…" : "Connect wallet"}
            </Button>
            {connect.error && (
              <p role="alert" className="text-sm text-destructive">
                {connect.error.message}
              </p>
            )}
          </>
        ) : (
          <>
            <p className="text-sm text-muted-foreground" title={address}>
              {formatAddress(address)}
            </p>
            {balance.isError ? (
              <p role="alert" className="text-sm text-destructive">
                {balance.error.message}
              </p>
            ) : balance.data ? (
              <>
                <p className="font-mono text-2xl font-semibold">
                  {formatUnits(balance.data.balance)} uIDX
                </p>
                <p className="text-xs text-muted-foreground">
                  Updated {new Date(balance.data.readAt).toLocaleTimeString()}
                </p>
              </>
            ) : (
              <p role="status">Reading shares…</p>
            )}
            <Button
              variant="outline"
              size="sm"
              disabled={balance.isFetching}
              onClick={() => void balance.refetch()}
            >
              {balance.isFetching ? "Refreshing…" : "Refresh"}
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}

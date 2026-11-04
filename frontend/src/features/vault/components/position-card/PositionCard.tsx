"use client";

import Link from "next/link";

import { routes } from "@/config/routes";

import { formatAddress } from "@/lib/format-address";
import { formatUnits } from "@/lib/format-units";

import { useAuthStore } from "@/stores/auth.store";

import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/ui";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { useShareBalance } from "@/features/vault/hooks/use-share-balance";

export function PositionCard() {
  const session = useAuthStore((state) => state.session);
  const user = useCurrentUser();
  const address = session ? (user.data?.walletAddress ?? "") : "";
  const balance = useShareBalance(address);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Your position</CardTitle>
        <CardDescription>Your uIDX share balance.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {!session ? (
          <Button asChild variant="outline">
            <Link href={routes.signIn}>Connect wallet</Link>
          </Button>
        ) : user.isError ? (
          <p role="alert" className="text-sm text-destructive">
            Couldn&apos;t load your account. Try signing in again.
          </p>
        ) : !address ? (
          <p role="status">Loading your account…</p>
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

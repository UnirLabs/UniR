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
        <CardDescription>
          Optional wallet view. The public vault does not require sign-in.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {!session ? (
          <Button asChild variant="outline">
            <Link href={routes.signIn}>Connect wallet</Link>
          </Button>
        ) : user.isError ? (
          <p role="alert" className="text-sm text-destructive">
            Account unavailable. Check the backend or sign in again. Public vault reads remain
            available.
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
                  Last read: {new Date(balance.data.readAt).toISOString()} · Ledger{" "}
                  {balance.data.ledger}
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
              {balance.isFetching ? "Refreshing shares…" : "Refresh shares"}
            </Button>
          </>
        )}
        <p className="text-xs text-muted-foreground">
          Deposit and redeem controls are planned for Week 3.
        </p>
      </CardContent>
    </Card>
  );
}

"use client";

import Image from "next/image";

import { CircleUserRound } from "lucide-react";

import { formatAddress } from "@/lib/format-address";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/ui";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";

export function MeOverview() {
  const { data: user, isPending, isError, error } = useCurrentUser();

  if (isPending) {
    return <div className="h-56 animate-pulse rounded-2xl bg-muted" aria-hidden="true" />;
  }

  if (isError) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Overview</CardTitle>
          <CardDescription>
            {error instanceof Error ? error.message : "An error occurred."}
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  if (!user) {
    return null;
  }

  const displayName = user.username?.trim() || formatAddress(user.walletAddress);

  return (
    <section className="space-y-6">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">Overview</h1>
        <p className="text-sm text-muted-foreground">Active user session information.</p>
      </div>

      <Card className="overflow-hidden">
        <CardHeader className="border-b bg-muted/40">
          <div className="flex flex-col gap-4 md:flex-row md:items-center">
            <div className="relative flex size-20 items-center justify-center overflow-hidden rounded-full border">
              {user.image ? (
                <Image
                  src={user.image}
                  alt={displayName}
                  className="object-cover"
                  fill
                  unoptimized
                />
              ) : (
                <CircleUserRound className="size-10 text-muted-foreground" aria-hidden="true" />
              )}
            </div>
            <div className="space-y-1">
              <CardTitle className="text-2xl">{displayName}</CardTitle>
              <CardDescription>{formatAddress(user.walletAddress)}</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="grid gap-4 py-6 md:grid-cols-2">
          <div className="space-y-1">
            <div className="text-sm font-medium text-muted-foreground">User ID</div>
            <div className="text-sm break-all">{user.id}</div>
          </div>
          <div className="space-y-1">
            <div className="text-sm font-medium text-muted-foreground">Joined</div>
            <div className="text-sm">{new Date(user.createdAt).toLocaleString()}</div>
          </div>
          <div className="space-y-1 md:col-span-2">
            <div className="text-sm font-medium text-muted-foreground">Bio</div>
            <div className="text-sm">{user.bio || "No bio provided."}</div>
          </div>
        </CardContent>
      </Card>
    </section>
  );
}

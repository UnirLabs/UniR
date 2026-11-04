"use client";

import { RefreshCw } from "lucide-react";

import { Button } from "@/ui";
import { BasketTable } from "@/features/vault/components/basket-table/BasketTable";
import { ContractsCard } from "@/features/vault/components/contracts-card/ContractsCard";
import { NavCard } from "@/features/vault/components/nav-card/NavCard";
import { PositionCard } from "@/features/vault/components/position-card/PositionCard";
import { useVaultConfig } from "@/features/vault/hooks/use-vault-config";
import { useVaultNav } from "@/features/vault/hooks/use-vault-nav";

export function VaultOverview() {
  const config = useVaultConfig();
  const nav = useVaultNav();
  const refreshing = config.isFetching || nav.isFetching;
  return (
    <div className="container max-w-6xl space-y-8 py-10 md:py-14">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <p className="text-xs font-semibold tracking-widest text-muted-foreground uppercase">
            uIDX index vault
          </p>
          <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">
            Inside the UniR vault
          </h1>
          <p className="max-w-2xl text-muted-foreground">
            Live contracts, basket composition and net asset value.
          </p>
        </div>
        <Button
          variant="outline"
          disabled={refreshing}
          onClick={() => void Promise.all([config.refetch(), nav.refetch()])}
        >
          <RefreshCw className={refreshing ? "animate-spin" : ""} aria-hidden="true" />
          {refreshing ? "Refreshing…" : "Refresh"}
        </Button>
      </div>
      <section aria-label="Live vault data" aria-busy={refreshing} className="space-y-6">
        {config.isError && (
          <p
            role="alert"
            className="rounded-lg border border-destructive/40 p-4 text-sm text-destructive"
          >
            Couldn&apos;t load vault configuration. {config.error.message}
          </p>
        )}
        <div className="grid items-start gap-6 lg:grid-cols-[1fr_1.4fr]">
          <ContractsCard config={config.isError ? undefined : config.data?.config} />
          {config.isError ? (
            <div className="rounded-xl border p-6 text-sm text-muted-foreground">
              Basket unavailable. Try refreshing.
            </div>
          ) : config.data ? (
            <div className="min-w-0 space-y-2">
              <BasketTable constituents={config.data.constituents} />
              <p className="text-xs text-muted-foreground">
                Updated {new Date(config.data.readAt).toLocaleTimeString()}
              </p>
            </div>
          ) : (
            <div role="status" className="animate-pulse rounded-xl bg-muted p-8">
              Loading basket…
            </div>
          )}
        </div>
        {nav.isError ? (
          <p
            role="alert"
            className="rounded-lg border border-destructive/40 p-4 text-sm text-destructive"
          >
            Couldn&apos;t load NAV. {nav.error.message}
          </p>
        ) : nav.data ? (
          <NavCard data={nav.data} />
        ) : (
          <div role="status" className="animate-pulse rounded-xl bg-muted p-8">
            Calculating NAV…
          </div>
        )}
      </section>
      <PositionCard />
    </div>
  );
}

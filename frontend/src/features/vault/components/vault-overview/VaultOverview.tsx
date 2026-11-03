"use client";

import { RefreshCw } from "lucide-react";

import { Button } from "@/ui";
import { BasketTable } from "@/features/vault/components/basket-table/BasketTable";
import { ContractsCard } from "@/features/vault/components/contracts-card/ContractsCard";
import { EvidenceCard } from "@/features/vault/components/evidence-card/EvidenceCard";
import { NavCard } from "@/features/vault/components/nav-card/NavCard";
import { PositionCard } from "@/features/vault/components/position-card/PositionCard";
import { TestnetBanner } from "@/features/vault/components/testnet-banner/TestnetBanner";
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
            Week 1 · Contract explorer
          </p>
          <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">
            Inside the UniR vault
          </h1>
          <p className="max-w-2xl text-muted-foreground">
            See what is deployed, how the basket is valued, and the evidence behind it.
          </p>
        </div>
        <Button
          variant="outline"
          disabled={refreshing}
          onClick={() => void Promise.all([config.refetch(), nav.refetch()])}
        >
          <RefreshCw className={refreshing ? "animate-spin" : ""} aria-hidden="true" />
          {refreshing ? "Reading testnet…" : "Refresh live reads"}
        </Button>
      </div>
      <TestnetBanner />
      <section aria-label="Live vault data" aria-busy={refreshing} className="space-y-6">
        <p role="status" className="text-xs text-muted-foreground">
          {refreshing
            ? "Refreshing unsigned simulations. Previously read values, if shown, retain their original timestamps."
            : "Last-read snapshots · refresh manually for updates. No transactions are signed or submitted."}
        </p>
        {config.isError && (
          <p
            role="alert"
            className="rounded-lg border border-destructive/40 p-4 text-sm text-destructive"
          >
            Live configuration unavailable: {config.error.message} Historical evidence is still
            available below.
          </p>
        )}
        <div className="grid items-start gap-6 lg:grid-cols-[1fr_1.4fr]">
          <ContractsCard config={config.isError ? undefined : config.data?.config} />
          {config.isError ? (
            <div className="rounded-xl border p-6 text-sm text-muted-foreground">
              Live basket data is hidden until a successful refresh.
            </div>
          ) : config.data ? (
            <div className="min-w-0 space-y-2">
              <BasketTable constituents={config.data.constituents} />
              <p className="text-xs text-muted-foreground">
                Configuration read: {new Date(config.data.readAt).toISOString()} · Ledgers{" "}
                {config.data.ledger} / {config.data.basketLedger}
              </p>
            </div>
          ) : (
            <div role="status" className="animate-pulse rounded-xl bg-muted p-8">
              Reading basket configuration…
            </div>
          )}
        </div>
        {nav.isError ? (
          <p
            role="alert"
            className="rounded-lg border border-destructive/40 p-4 text-sm text-destructive"
          >
            NAV unavailable: {nav.error.message} No historical or fabricated NAV is substituted.
          </p>
        ) : nav.data ? (
          <NavCard data={nav.data} />
        ) : (
          <div role="status" className="animate-pulse rounded-xl bg-muted p-8">
            Simulating NAV with mock prices…
          </div>
        )}
      </section>
      <PositionCard />
      <EvidenceCard />
    </div>
  );
}

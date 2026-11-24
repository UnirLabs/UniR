"use client";

import type { Ref } from "react";

import { ShieldCheck, Wallet } from "lucide-react";

import { formatAddress } from "@/lib/format-address";

import { ExplorerLink } from "@/components/shared";
import { Button, Tabs, TabsContent, TabsList, TabsTrigger } from "@/ui";
import {
  AccountSetupSteps,
  needsAccountSetup
} from "@/features/invest/components/account-checklist/AccountChecklist";
import { DepositForm } from "@/features/invest/components/deposit-form/DepositForm";
import { PositionSummary } from "@/features/invest/components/position-summary/PositionSummary";
import { RedeemPanel } from "@/features/invest/components/redeem-panel/RedeemPanel";
import { useInvestorAccount } from "@/features/invest/hooks/use-investor-account";
import { useInvestorWallet } from "@/features/invest/hooks/use-investor-wallet";
import type { getVaultNav } from "@/features/vault/api/get-vault-nav.api";

export type TradeTab = "deposit" | "redeem";
type Nav = Awaited<ReturnType<typeof getVaultNav>>["nav"];
type Props = {
  tab: TradeTab;
  onTabChange: (tab: TradeTab) => void;
  nav?: Nav;
  paused?: boolean;
  ref?: Ref<HTMLElement>;
};

const isTradeTab = (value: string): value is TradeTab => value === "deposit" || value === "redeem";

function ConnectPrompt({ action }: { action: TradeTab }) {
  const { hydrated, connect } = useInvestorWallet();
  if (!hydrated) {
    return (
      <div role="status" className="h-32 animate-pulse rounded-lg bg-muted/60">
        <span className="sr-only">Loading wallet…</span>
      </div>
    );
  }
  return (
    <div className="space-y-4 py-2 text-center">
      <span className="mx-auto flex size-11 items-center justify-center rounded-full bg-primary/10 text-primary">
        <Wallet className="size-5" aria-hidden="true" />
      </span>
      <div className="space-y-1">
        <p className="font-medium">Connect a wallet to {action}</p>
        <p className="text-sm text-muted-foreground">
          Varial (formerly Freighter) or another Stellar wallet on Testnet. No sign-in needed.
        </p>
      </div>
      <Button
        size="lg"
        className="w-full"
        onClick={() => connect.mutate()}
        disabled={connect.isPending}
      >
        {connect.isPending ? "Connecting…" : "Connect wallet"}
      </Button>
      {connect.error && (
        <p role="alert" className="text-sm text-destructive">
          {connect.error.message}
        </p>
      )}
    </div>
  );
}

/**
 * Deposit | Redeem panel for the vault page. Both forms stay mounted so switching tabs never
 * hides an in-flight signature or submission.
 */
export function TradePanel({ tab, onTabChange, nav, paused, ref }: Props) {
  const { address } = useInvestorWallet();
  const account = useInvestorAccount(address);
  const setupNeeded = needsAccountSetup(account.data);
  const unfunded = account.data !== undefined && !account.data.exists;

  return (
    <section
      ref={ref}
      id="trade"
      aria-labelledby="trade-heading"
      tabIndex={-1}
      className="scroll-mt-24 rounded-2xl border bg-card p-4 shadow-sm outline-none md:p-5"
    >
      <h2 id="trade-heading" className="sr-only">
        Trade uIDX
      </h2>
      <Tabs value={tab} onValueChange={(value) => isTradeTab(value) && onTabChange(value)}>
        <TabsList className="h-10 w-full">
          <TabsTrigger value="deposit" className="text-sm">
            Deposit
          </TabsTrigger>
          <TabsTrigger value="redeem" className="text-sm">
            Redeem
          </TabsTrigger>
        </TabsList>

        {!address ? (
          <div className="pt-4">
            {(["deposit", "redeem"] as const).map((value) => (
              <TabsContent key={value} value={value}>
                <ConnectPrompt action={value} />
              </TabsContent>
            ))}
          </div>
        ) : (
          <div className="space-y-4 pt-3">
            <p className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>Connected</span>
              <ExplorerLink
                type="account"
                id={address}
                network="TESTNET"
                title={address}
                aria-label={`Your wallet ${address} on Stellar Expert`}
                className="font-mono"
              >
                {formatAddress(address)}
              </ExplorerLink>
            </p>
            {paused && (
              <p
                role="alert"
                className="rounded-lg border border-destructive/40 p-3 text-sm text-destructive"
              >
                The vault is paused. Deposits and USDC redemptions are disabled.
              </p>
            )}
            {account.isError && (
              <p role="alert" className="text-sm text-destructive">
                Couldn&apos;t read your account. {account.error.message}
              </p>
            )}
            {((tab === "deposit" && setupNeeded) || unfunded) && (
              <div className="space-y-1 rounded-lg border border-gold/40 bg-gold/5 px-3 py-2">
                <p className="text-xs font-semibold">Finish wallet setup</p>
                <AccountSetupSteps address={address} compact />
              </div>
            )}
            <TabsContent value="deposit" forceMount className="data-[state=inactive]:hidden">
              <DepositForm address={address} navPerShare={nav?.nav_per_share} paused={paused} />
            </TabsContent>
            <TabsContent value="redeem" forceMount className="data-[state=inactive]:hidden">
              <RedeemPanel address={address} nav={nav} embedded />
            </TabsContent>
            <PositionSummary address={address} nav={nav} />
          </div>
        )}
      </Tabs>
      <p className="mt-4 flex items-start gap-1.5 text-[11px] leading-snug text-muted-foreground">
        <ShieldCheck className="mt-px size-3.5 shrink-0" aria-hidden="true" />
        Every transaction is simulated first and signed in your wallet. Testnet assets only.
      </p>
    </section>
  );
}

"use client";

import { CheckCircle2, Circle, ExternalLink, LogOut, Wallet } from "lucide-react";

import { formatAddress } from "@/lib/format-address";
import { formatUnits } from "@/lib/format-units";

import { ExplorerLink } from "@/components/shared";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/ui";
import { usdcAsset } from "@/features/invest/api/get-investor-account.api";
import {
  useAddTrustlines,
  useFriendbot,
  useInvestorAccount
} from "@/features/invest/hooks/use-investor-account";
import { useInvestorWallet } from "@/features/invest/hooks/use-investor-wallet";

const CIRCLE_FAUCET_URL = "https://faucet.circle.com";

function Item({
  done,
  label,
  children
}: {
  done: boolean;
  label: string;
  children?: React.ReactNode;
}) {
  const Icon = done ? CheckCircle2 : Circle;
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-2">
      <span className="flex items-center gap-2 text-sm">
        <Icon
          className={done ? "size-4 text-primary" : "size-4 text-muted-foreground"}
          aria-hidden="true"
        />
        {label}
        <span className="sr-only">{done ? "(done)" : "(to do)"}</span>
      </span>
      {children}
    </li>
  );
}

/** Testnet account setup: funding, USDC trustline and test USDC (shared with the trade panel). */
export function AccountSetupSteps({
  address,
  compact = false
}: {
  address: string;
  compact?: boolean;
}) {
  const account = useInvestorAccount(address);
  const trustline = useAddTrustlines(address);
  const friendbot = useFriendbot(address);
  const data = account.data;
  const error = trustline.error ?? friendbot.error;
  if (!data) return null;
  return (
    <div className="space-y-2">
      <ul className={compact ? "divide-y text-sm [&>li]:py-1.5" : "divide-y"}>
        <Item
          done={data.exists}
          label={data.exists ? `${formatUnits(data.xlm)} XLM` : "Account not funded"}
        >
          {!data.exists && (
            <Button size="sm" onClick={() => friendbot.mutate()} disabled={friendbot.isPending}>
              {friendbot.isPending ? "Funding…" : "Fund with Friendbot"}
            </Button>
          )}
        </Item>
        <Item
          done={data.usdc.exists && data.usdc.authorized}
          label={data.usdc.exists ? "USDC trustline" : "USDC trustline missing"}
        >
          {data.exists && !data.usdc.exists && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => trustline.mutate([usdcAsset()])}
              disabled={trustline.isPending}
            >
              {trustline.isPending ? "Adding…" : "Add USDC trustline"}
            </Button>
          )}
        </Item>
        <Item
          done={data.usdc.balance > 0n}
          label={`${formatUnits(data.usdc.balance)} USDC available`}
        >
          {data.usdc.exists && data.usdc.balance === 0n && (
            <Button asChild size="sm" variant="secondary">
              <a href={CIRCLE_FAUCET_URL} target="_blank" rel="noopener noreferrer">
                Get test USDC <ExternalLink aria-hidden="true" />
              </a>
            </Button>
          )}
        </Item>
      </ul>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error.message}
        </p>
      )}
    </div>
  );
}

/** Whether the wallet still needs Testnet setup before it can deposit. */
export const needsAccountSetup = (data?: {
  exists: boolean;
  usdc: { exists: boolean; authorized: boolean; balance: bigint };
}) =>
  data !== undefined &&
  (!data.exists || !data.usdc.exists || !data.usdc.authorized || data.usdc.balance === 0n);

export function AccountChecklist() {
  const { address, hydrated, isSession, connect, disconnect, isDisconnecting, disconnectError } =
    useInvestorWallet();
  const account = useInvestorAccount(address);
  const data = account.data;
  const error = connect.error ?? disconnectError;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Wallet className="size-5" aria-hidden="true" /> Wallet
        </CardTitle>
        <CardDescription>
          {isSession
            ? "Signed in with your Stellar wallet on Testnet."
            : "Connect Varial (formerly Freighter) or another Stellar wallet on Testnet."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {!hydrated ? (
          <p role="status" className="text-sm text-muted-foreground">
            Loading wallet…
          </p>
        ) : !address ? (
          <Button onClick={() => connect.mutate()} disabled={connect.isPending}>
            {connect.isPending ? "Connecting…" : "Connect wallet"}
          </Button>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <ExplorerLink type="account" id={address} network="TESTNET" title={address}>
                <span className="font-mono text-sm">{formatAddress(address)} ↗</span>
              </ExplorerLink>
              <Button
                variant="ghost"
                size="sm"
                disabled={isDisconnecting}
                onClick={() => void disconnect()}
              >
                <LogOut aria-hidden="true" />
                {isSession ? (isDisconnecting ? "Logging out…" : "Log out") : "Disconnect"}
              </Button>
            </div>
            {account.isError ? (
              <p role="alert" className="text-sm text-destructive">
                Couldn&apos;t read your account. {account.error.message}
              </p>
            ) : !data ? (
              <p role="status" className="text-sm text-muted-foreground">
                Reading account…
              </p>
            ) : (
              <AccountSetupSteps address={address} />
            )}
          </>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error.message}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

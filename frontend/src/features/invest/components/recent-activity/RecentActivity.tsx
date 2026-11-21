"use client";

import { useEffect } from "react";

import { useQuery } from "@tanstack/react-query";
import { rpc } from "@stellar/stellar-sdk";

import { contractsConfig } from "@/config/contracts.config";

import { formatUnits } from "@/lib/format-units";

import {
  loadActivity,
  updateActivity,
  useInvestorActivityStore,
  type Activity
} from "@/stores/investor-activity.store";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/ui";
import { investKeys } from "@/features/invest/api/query-keys";
import { investorRpc } from "@/features/invest/api/soroban-tx.api";
import { KeeperTracker } from "@/features/invest/components/keeper-tracker/KeeperTracker";
import { TxLink } from "@/features/invest/components/tx-status/TxStatus";

const labels: Record<Activity["kind"], string> = {
  deposit: "Deposit",
  redeem: "Redeem (USDC)",
  redeem_in_kind: "Redeem (in kind)",
  restore: "Restore archived data"
};
const code = (token: string) =>
  token === contractsConfig.usdc
    ? "USDC"
    : (contractsConfig.feeds.find((feed) => feed.token === token)?.code ?? "?");

function describe(item: Activity): string {
  const amountIn = item.amountIn ? formatUnits(BigInt(item.amountIn)) : null;
  const amountOut = item.amountOut ? formatUnits(BigInt(item.amountOut)) : null;
  if (item.kind === "deposit") return `${amountIn ?? "?"} USDC → ${amountOut ?? "…"} uIDX`;
  if (item.kind === "redeem") return `${amountIn ?? "?"} uIDX → ${amountOut ?? "…"} USDC`;
  if (item.kind === "redeem_in_kind") {
    const out = item.payouts
      ?.filter(([, value]) => value !== "0")
      .map(([token, value]) => `${formatUnits(BigInt(value))} ${code(token)}`)
      .join(", ");
    return `${amountIn ?? "?"} uIDX → ${out ?? "…"}`;
  }
  return "";
}

/** Read-only reconciliation of a recorded hash whose outcome was unknown. Never resends. */
function PendingCheck({ address, hash }: { address: string; hash: string }) {
  const { data } = useQuery({
    queryKey: [...investKeys.all(), "tx", hash] as const,
    queryFn: () => investorRpc.getTransaction(hash),
    refetchInterval: (query) =>
      query.state.data?.status === rpc.Api.GetTransactionStatus.NOT_FOUND ? 10_000 : false,
    retry: false
  });
  useEffect(() => {
    if (data?.status === rpc.Api.GetTransactionStatus.SUCCESS) {
      updateActivity(address, hash, { status: "SUCCESS", ledger: data.ledger });
    } else if (data?.status === rpc.Api.GetTransactionStatus.FAILED) {
      updateActivity(address, hash, { status: "FAILED", ledger: data.ledger });
    }
  }, [address, data, hash]);
  return null;
}

export function RecentActivity({ address }: { address: string }) {
  const items = useInvestorActivityStore((state) => state.byAddress[address]);
  useEffect(() => loadActivity(address), [address]);
  const visible = items ?? [];
  return (
    <Card>
      <CardHeader>
        <CardTitle>Recent activity</CardTitle>
        <CardDescription>
          Your last transactions from this browser and their Keeper swaps.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {visible.length === 0 ? (
          <p className="text-sm text-muted-foreground">No transactions yet.</p>
        ) : (
          <ul className="divide-y">
            {visible.map((item) => (
              <li key={item.hash} className="space-y-2 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span className="font-semibold">{labels[item.kind]}</span>
                  <span className="font-mono">{describe(item)}</span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span>
                    {item.status}
                    {item.ledger ? ` · ledger ${item.ledger}` : ""} ·{" "}
                    {new Date(item.createdAt).toLocaleString()}
                  </span>
                  <TxLink hash={item.hash} />
                </div>
                {item.status === "PENDING" && <PendingCheck address={address} hash={item.hash} />}
                {item.status === "SUCCESS" && item.kind !== "restore" && (
                  <KeeperTracker
                    compact
                    txHash={item.hash}
                    ledger={item.ledger}
                    kind={
                      item.kind === "deposit"
                        ? "deposit"
                        : item.kind === "redeem"
                          ? "redeem"
                          : "redeem_in_kind"
                    }
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

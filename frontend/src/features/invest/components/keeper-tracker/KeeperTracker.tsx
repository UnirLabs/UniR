"use client";

import { AlertTriangle, CheckCircle2, Info, Loader2 } from "lucide-react";

import { contractsConfig } from "@/config/contracts.config";

import { formatUnits } from "@/lib/format-units";
import { cn } from "@/lib/utils";

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/ui";
import { TxLink } from "@/features/invest/components/tx-status/TxStatus";
import { useKeeperTracking } from "@/features/invest/hooks/use-keeper-tracking";
import type { TriggerKind } from "@/features/invest/lib/keeper-tracking";

const code = (token: string) =>
  token === contractsConfig.usdc
    ? "USDC"
    : (contractsConfig.feeds.find((feed) => feed.token === token)?.code ?? "?");

const icons = {
  unavailable: Info,
  indexing: Loader2,
  executing: Loader2,
  none: CheckCircle2,
  complete: CheckCircle2,
  attention: AlertTriangle
} as const;

type Props = { txHash: string; ledger?: number; kind: TriggerKind; compact?: boolean };

/** Live Keeper swap status for one investor transaction (BUY after deposit, SELL after redeem). */
export function KeeperTracker({ txHash, ledger, kind, compact = false }: Props) {
  const { data, isPending } = useKeeperTracking(txHash, ledger, kind);
  const state = data?.state;
  const Icon = state ? icons[state.phase] : Loader2;
  const spinning = !state || state.phase === "indexing" || state.phase === "executing";
  return (
    <section aria-label="Keeper swap execution" aria-live="polite" className="space-y-3">
      <p
        className={cn(
          "flex items-center gap-2 text-sm",
          state?.phase === "attention" && "text-destructive",
          state?.phase === "unavailable" && "text-muted-foreground"
        )}
        data-testid="keeper-state"
        data-phase={state?.phase ?? "loading"}
      >
        <Icon className={cn("size-4 shrink-0", spinning && "animate-spin")} aria-hidden="true" />
        <span>
          {isPending || !state ? "Checking Keeper status…" : state.message}
          {state && "total" in state && ` (${state.done}/${state.total} legs)`}
        </span>
      </p>
      {!compact && data && data.intents.length > 0 && (
        <div className="min-w-0 overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Leg</TableHead>
                <TableHead>Asset</TableHead>
                <TableHead>In</TableHead>
                <TableHead>Out (min)</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Tx</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.intents.map((leg) => (
                <TableRow key={leg.intentId}>
                  <TableCell className="font-semibold">{leg.sideLabel}</TableCell>
                  <TableCell>
                    {code(leg.sideLabel === "SELL" ? leg.tokenIn : leg.tokenOut)}
                  </TableCell>
                  <TableCell className="font-mono">
                    {formatUnits(leg.amountIn)} {code(leg.tokenIn)}
                  </TableCell>
                  <TableCell className="font-mono">
                    {leg.amountOut !== null ? formatUnits(leg.amountOut) : "—"} (
                    {formatUnits(leg.minOut)})
                  </TableCell>
                  <TableCell>{leg.statusLabel}</TableCell>
                  <TableCell>{leg.txHash ? <TxLink hash={leg.txHash} /> : "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </section>
  );
}

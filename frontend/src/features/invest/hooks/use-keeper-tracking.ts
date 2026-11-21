"use client";

import { useRef } from "react";

import { useQuery } from "@tanstack/react-query";

import { getKeeperIntents, getKeeperStatus } from "@/features/invest/api/keeper.api";
import { investKeys } from "@/features/invest/api/query-keys";
import {
  isTerminal,
  summarizeKeeper,
  type TriggerKind
} from "@/features/invest/lib/keeper-tracking";

const POLL_MS = 5_000;
const UNAVAILABLE_POLL_MS = 15_000;
/** "No swaps" is re-checked briefly: planning commits shortly after ingestion. */
const NONE_GRACE_MS = 30_000;

export function useKeeperTracking(txHash: string, txLedger: number | undefined, kind: TriggerKind) {
  const noneSince = useRef<number | null>(null);
  const query = useQuery({
    queryKey: investKeys.keeperIntents(txHash),
    queryFn: async () => {
      const [intents, status] = await Promise.allSettled([
        getKeeperIntents(txHash),
        getKeeperStatus()
      ]);
      const state = summarizeKeeper({
        kind,
        txHash,
        txLedger,
        intents: intents.status === "fulfilled" ? intents.value : undefined,
        status: status.status === "fulfilled" ? status.value : undefined,
        error: intents.status === "rejected"
      });
      const now = Date.now();
      if (state.phase === "none") noneSince.current ??= now;
      else noneSince.current = null;
      const terminal =
        state.phase === "none"
          ? now - (noneSince.current ?? now) > NONE_GRACE_MS
          : isTerminal(state);
      return {
        state,
        terminal,
        intents: intents.status === "fulfilled" ? intents.value : []
      };
    },
    refetchInterval: (current) => {
      const data = current.state.data;
      if (data?.terminal) return false;
      return data?.state.phase === "unavailable" ? UNAVAILABLE_POLL_MS : POLL_MS;
    },
    // Investors often switch to the explorer tab; polling stops itself once terminal.
    refetchIntervalInBackground: true,
    retry: false,
    structuralSharing: false
  });
  return query;
}

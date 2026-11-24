"use client";

import { useState } from "react";

import { useQueries } from "@tanstack/react-query";

import { listKeeperIntents } from "@/features/invest/api/keeper.api";
import { getVaultActivity } from "@/features/vault/api/get-vault-activity.api";
import { vaultKeys } from "@/features/vault/api/query-keys";
import {
  hasNextPage,
  mergeFeed,
  rebalanceEntries,
  vaultEntries,
  type FeedEntry
} from "@/features/vault/lib/activity-feed";
import { VaultActivityType } from "@/features/vault/schemas/vault-activity.schema";

export type ActivityFilter = "all" | "deposits" | "redeems" | "rebalances";
type StreamId = "vault" | "deposits" | "redeems" | "redeemsInKind" | "keeper";

const PAGE_SIZE = 20;
const KEEPER_PAGE_SIZE = 40;

const streamsFor: Record<ActivityFilter, StreamId[]> = {
  all: ["vault", "keeper"],
  deposits: ["deposits"],
  redeems: ["redeems", "redeemsInKind"],
  rebalances: ["keeper"]
};

const vaultType: Partial<Record<StreamId, number>> = {
  deposits: VaultActivityType.DEPOSIT,
  redeems: VaultActivityType.REDEEM,
  redeemsInKind: VaultActivityType.REDEEM_IN_KIND
};

type Page = { entries: FeedEntry[]; hasNext: boolean };

async function fetchPage(stream: StreamId, page: number): Promise<Page> {
  if (stream === "keeper") {
    const response = await listKeeperIntents({ page, limit: KEEPER_PAGE_SIZE });
    return {
      // Regrouped after merging all loaded pages (a rebalance can span a page boundary).
      entries: rebalanceEntries(response.data),
      hasNext: hasNextPage(response.pagination, response.data.length, KEEPER_PAGE_SIZE)
    };
  }
  const response = await getVaultActivity({ page, limit: PAGE_SIZE, type: vaultType[stream] });
  return {
    entries: vaultEntries(response.data),
    hasNext: hasNextPage(response.pagination, response.data.length, PAGE_SIZE)
  };
}

/** Public vault deposits/redeems merged with Keeper rebalancing legs, newest first. */
export function useVaultActivity(filter: ActivityFilter) {
  const [pages, setPages] = useState<Record<StreamId, number>>({
    vault: 1,
    deposits: 1,
    redeems: 1,
    redeemsInKind: 1,
    keeper: 1
  });
  const streams = streamsFor[filter];
  const plan = streams.flatMap((stream) =>
    Array.from({ length: pages[stream] }, (_, index) => ({ stream, page: index + 1 }))
  );
  const results = useQueries({
    queries: plan.map(({ stream, page }) => ({
      queryKey: vaultKeys.activity(stream, page),
      queryFn: () => fetchPage(stream, page),
      retry: false,
      staleTime: 30_000,
      structuralSharing: false
    }))
  });

  const perStream = streams.map((stream) => {
    const own = results.filter((_, index) => plan[index]!.stream === stream);
    const loaded = own.flatMap((result) => (result.data ? [result.data] : []));
    const last = own[own.length - 1];
    const keeperIntents = loaded.flatMap((page) =>
      page.entries.flatMap((entry) => (entry.kind === "rebalance" ? entry.legs : []))
    );
    return {
      stream,
      entries:
        stream === "keeper"
          ? rebalanceEntries(keeperIntents)
          : loaded.flatMap((page) => page.entries),
      hasNext: Boolean(last?.data?.hasNext),
      pending: own.some((result) => result.isPending),
      fetching: own.some((result) => result.isFetching),
      error: own.find((result) => result.isError)?.error ?? null
    };
  });

  const { entries } = mergeFeed(perStream);
  const failed = perStream.filter((stream) => stream.error);
  const hasNext = perStream.some((stream) => stream.hasNext && !stream.error);

  return {
    entries,
    isPending: perStream.some((stream) => stream.pending) && entries.length === 0,
    isFetching: perStream.some((stream) => stream.fetching),
    /** Every stream failed (backend down). */
    isError: failed.length === perStream.length,
    /** Some streams failed (e.g. Keeper API off) while others loaded. */
    partialError: failed.length > 0 && failed.length < perStream.length,
    hasNext,
    loadMore: () =>
      setPages((current) => {
        const next = { ...current };
        for (const stream of perStream) {
          if (stream.hasNext && !stream.error) next[stream.stream] += 1;
        }
        return next;
      }),
    refetch: () => Promise.all(results.map((result) => result.refetch()))
  };
}

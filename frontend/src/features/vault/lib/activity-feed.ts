import type { KeeperIntent } from "@/features/invest/schemas/keeper.schema";
import type { VaultActivityItem } from "@/features/vault/schemas/vault-activity.schema";

export type FeedEntry =
  | { kind: "vault"; id: string; t: number | null; item: VaultActivityItem }
  | {
      kind: "rebalance";
      id: string;
      t: number | null;
      side: string;
      triggerEvent: string;
      legs: KeeperIntent[];
    };

type FeedStream = { entries: FeedEntry[]; hasNext: boolean };

const toTime = (iso: string | undefined): number | null => {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? null : ms;
};

export const vaultEntries = (items: VaultActivityItem[]): FeedEntry[] =>
  items.map((item) => ({ kind: "vault", id: item.eventId, t: toTime(item.createdAt), item }));

/** One rebalance row per triggering vault event and side (BUY after deposits, SELL after redeems). */
export function rebalanceEntries(intents: KeeperIntent[]): FeedEntry[] {
  const groups = new Map<string, KeeperIntent[]>();
  for (const intent of intents) {
    const key = `${intent.triggerEvent}:${intent.sideLabel}`;
    const legs = groups.get(key);
    if (legs) {
      if (!legs.some((leg) => leg.intentId === intent.intentId)) legs.push(intent);
    } else {
      groups.set(key, [intent]);
    }
  }
  return [...groups.entries()].map(([key, legs]) => {
    const times = legs.map((leg) => toTime(leg.createdAt)).filter((t): t is number => t !== null);
    legs.sort((a, b) => a.legIndex - b.legIndex);
    return {
      kind: "rebalance",
      id: key,
      t: times.length > 0 ? Math.max(...times) : null,
      side: legs[0]!.sideLabel,
      triggerEvent: legs[0]!.triggerEvent,
      legs
    };
  });
}

/** Offset pagination: `nextPage` is omitted on the last page; fall back to a full page. */
export function hasNextPage(
  pagination: { nextPage?: number | null; currentPage?: number; totalPages?: number } | undefined,
  count: number,
  limit: number
): boolean {
  if (pagination?.nextPage != null) return true;
  if (pagination?.currentPage !== undefined && pagination.totalPages !== undefined) {
    return pagination.currentPage < pagination.totalPages;
  }
  return count === limit;
}

/**
 * Merges newest-first paginated streams by time. Entries older than the oldest loaded entry of any
 * stream that still has more pages are held back, so "Load more" never reorders visible rows.
 * Undated entries (older Keeper API without `createdAt`) go last.
 */
export function mergeFeed(streams: FeedStream[]): { entries: FeedEntry[]; hidden: number } {
  let cutoff = -Infinity;
  for (const stream of streams) {
    if (!stream.hasNext) continue;
    const times = stream.entries.map((entry) => entry.t).filter((t): t is number => t !== null);
    if (times.length > 0) cutoff = Math.max(cutoff, Math.min(...times));
  }
  const all = streams.flatMap((stream) => stream.entries);
  const visible = all.filter((entry) => entry.t === null || entry.t >= cutoff);
  visible.sort((a, b) => {
    if (a.t === b.t) return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
    if (a.t === null) return 1;
    if (b.t === null) return -1;
    return b.t - a.t;
  });
  return { entries: visible, hidden: all.length - visible.length };
}

import { create } from "zustand";

/** Public, per-address activity log (hashes and amounts only). Never holds signed XDR. */
export type ActivityKind = "deposit" | "redeem" | "redeem_in_kind" | "restore";
export type ActivityStatus = "PENDING" | "SUCCESS" | "FAILED" | "REJECTED";
export type Activity = {
  hash: string;
  kind: ActivityKind;
  status: ActivityStatus;
  /** Integer base units as decimal strings (bigint is not JSON-serializable). */
  amountIn?: string;
  amountOut?: string;
  payouts?: [string, string][];
  ledger?: number;
  reason?: string;
  createdAt: number;
};

const MAX_ITEMS = 10;
const storageKey = (address: string) => `unir.activity.${address}`;

type ActivityState = { byAddress: Record<string, Activity[]> };
export const useInvestorActivityStore = create<ActivityState>(() => ({ byAddress: {} }));

function isActivity(value: unknown): value is Activity {
  const item = value as Activity;
  return (
    typeof item === "object" &&
    item !== null &&
    typeof item.hash === "string" &&
    /^[a-f0-9]{64}$/.test(item.hash) &&
    typeof item.kind === "string" &&
    typeof item.status === "string" &&
    typeof item.createdAt === "number"
  );
}

export function loadActivity(address: string): void {
  if (useInvestorActivityStore.getState().byAddress[address]) return;
  let items: Activity[] = [];
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(storageKey(address)) ?? "[]");
    items = Array.isArray(parsed) ? parsed.filter(isActivity).slice(0, MAX_ITEMS) : [];
  } catch {
    items = [];
  }
  useInvestorActivityStore.setState((state) => ({
    byAddress: { ...state.byAddress, [address]: items }
  }));
}

function save(address: string, items: Activity[]): void {
  useInvestorActivityStore.setState((state) => ({
    byAddress: { ...state.byAddress, [address]: items }
  }));
  try {
    window.localStorage.setItem(storageKey(address), JSON.stringify(items));
  } catch {
    // Storage unavailable: keep in memory only.
  }
}

/** Synchronous so the hash is persisted before the transaction is sent. */
export function recordActivity(address: string, activity: Activity): void {
  loadActivity(address);
  const items = useInvestorActivityStore.getState().byAddress[address] ?? [];
  save(
    address,
    [activity, ...items.filter((item) => item.hash !== activity.hash)].slice(0, MAX_ITEMS)
  );
}

export function updateActivity(address: string, hash: string, patch: Partial<Activity>): void {
  loadActivity(address);
  const items = useInvestorActivityStore.getState().byAddress[address] ?? [];
  save(
    address,
    items.map((item) => (item.hash === hash ? { ...item, ...patch, hash } : item))
  );
}

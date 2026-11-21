import type { KeeperIntent, KeeperStatus } from "@/features/invest/schemas/keeper.schema";

export type TriggerKind = "deposit" | "redeem" | "redeem_in_kind";
type TrackingState =
  | { phase: "unavailable"; message: string }
  | { phase: "indexing"; message: string }
  | { phase: "none"; message: string }
  | { phase: "executing"; message: string; done: number; total: number }
  | { phase: "complete"; message: string; done: number; total: number }
  | { phase: "attention"; message: string };

const CONFIRMED = 3;
const FAILED = 4;
const EXPIRED = 5;
const CANCELLED = 6;

/** Pure reduction of Keeper API reads into one investor-facing tracking state. */
export function summarizeKeeper(input: {
  kind: TriggerKind;
  txHash: string;
  txLedger?: number;
  status?: KeeperStatus;
  intents?: KeeperIntent[];
  error?: boolean;
}): TrackingState {
  const { status, intents } = input;
  if (input.error) {
    return {
      phase: "unavailable",
      message: "Keeper status is unavailable right now. Your transaction itself is final."
    };
  }
  if (status && !status.enabled) {
    return { phase: "unavailable", message: "Keeper tracking is disabled on this backend." };
  }
  if (intents && intents.length > 0) {
    const total = intents.length;
    if (intents.some((leg) => leg.status === FAILED || leg.status === EXPIRED)) {
      return {
        phase: "attention",
        message: "A Keeper swap needs operator review. Your shares are unaffected."
      };
    }
    const done = intents.filter(
      (leg) => leg.status === CONFIRMED || leg.status === CANCELLED
    ).length;
    return done === total
      ? { phase: "complete", message: "Basket rebalanced by the Keeper.", done, total }
      : { phase: "executing", message: "Keeper is executing basket swaps…", done, total };
  }
  const cursor = status?.cursor?.lastLedger;
  const latest = status?.latestEvent;
  const indexed =
    input.txLedger !== undefined && cursor !== undefined && cursor >= BigInt(input.txLedger);
  // Planning commits after ingestion: require evidence the trigger was processed.
  const processed =
    indexed &&
    latest != null &&
    (latest.ledger > BigInt(input.txLedger!) ||
      (latest.txHash === input.txHash && latest.processed));
  if (!processed) {
    return { phase: "indexing", message: "Waiting for the Keeper to index this transaction…" };
  }
  return {
    phase: "none",
    message:
      input.kind === "deposit"
        ? "No swaps needed: the deposit stays within the vault's USDC reserve."
        : "No swaps needed: the vault's USDC reserve is still healthy."
  };
}

export const isTerminal = (state: TrackingState) =>
  state.phase === "none" || state.phase === "complete" || state.phase === "attention";

import { get } from "@/lib/api";

import {
  KeeperIntentsResponseSchema,
  KeeperStatusSchema
} from "@/features/invest/schemas/keeper.schema";

/** Public, read-only Keeper API. A deposit/redeem is already final without it. */
export async function getKeeperIntents(triggerTx: string) {
  if (!/^[a-f0-9]{64}$/.test(triggerTx)) throw new Error("Invalid transaction hash.");
  const response = await get<unknown>("/v1/keeper/intents", {
    params: { triggerTx, limit: 20, order: "ASC" }
  });
  return KeeperIntentsResponseSchema.parse(response).data;
}

/** Newest-first page of all Keeper swap legs (public rebalancing activity). */
export async function listKeeperIntents({ page, limit }: { page: number; limit: number }) {
  return KeeperIntentsResponseSchema.parse(
    await get<unknown>("/v1/keeper/intents", { params: { page, limit, order: "DESC" } })
  );
}

export async function getKeeperStatus() {
  return KeeperStatusSchema.parse(await get<unknown>("/v1/keeper/status"));
}

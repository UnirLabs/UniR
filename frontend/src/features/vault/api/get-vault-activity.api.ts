import { get } from "@/lib/api";

import { VaultActivityResponseSchema } from "@/features/vault/schemas/vault-activity.schema";

/** Public, newest-first page of vault deposits/redemptions. `type` filters 1|2|3. */
export async function getVaultActivity({
  page,
  limit,
  type
}: {
  page: number;
  limit: number;
  type?: number;
}) {
  const response = await get<unknown>("/v1/vault/activity", {
    params: { page, limit, ...(type ? { type } : {}) }
  });
  return VaultActivityResponseSchema.parse(response);
}

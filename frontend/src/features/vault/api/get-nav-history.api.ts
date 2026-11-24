import { get } from "@/lib/api";

import {
  NavHistorySchema,
  type NavHistory,
  type NavRange
} from "@/features/vault/schemas/nav-history.schema";

const REQUEST_TIMEOUT_MS = 8_000;

/** Public, read-only NAV/share history sampled by the backend. Optional: live NAV never needs it. */
export async function getNavHistory(range: NavRange): Promise<NavHistory> {
  const response = await get<unknown>("/v1/vault/nav-history", {
    params: { range },
    timeout: REQUEST_TIMEOUT_MS
  });
  return NavHistorySchema.parse(response);
}

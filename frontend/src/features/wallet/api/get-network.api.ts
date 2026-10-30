import { get } from "@/lib/api";

import {
  StellarNetworkResponseSchema,
  type StellarNetworkResponse
} from "@/features/wallet/schemas/wallet.schema";

export const getStellarNetwork = async (signal?: AbortSignal): Promise<StellarNetworkResponse> => {
  const response = await get<unknown>("/v1/stellar/network", { signal });

  return StellarNetworkResponseSchema.parse(response);
};

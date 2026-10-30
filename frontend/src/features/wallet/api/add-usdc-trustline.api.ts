import { post } from "@/lib/api";

import {
  StellarTrustlineResponseSchema,
  type StellarTrustlineResponse
} from "@/features/wallet/schemas/wallet.schema";

export const addUsdcTrustline = async (): Promise<StellarTrustlineResponse> => {
  const response = await post<unknown>("/v1/stellar/accounts/me/usdc-trustline");

  return StellarTrustlineResponseSchema.parse(response);
};

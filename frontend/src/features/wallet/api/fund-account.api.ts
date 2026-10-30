import { post } from "@/lib/api";

import {
  StellarFundAccountResponseSchema,
  type StellarFundAccountResponse
} from "@/features/wallet/schemas/wallet.schema";

export const fundAccount = async (): Promise<StellarFundAccountResponse> => {
  const response = await post<unknown>("/v1/stellar/accounts/me/fund");

  return StellarFundAccountResponseSchema.parse(response);
};

import { get } from "@/lib/api";

import {
  StellarAccountStatusSchema,
  StellarAddressSchema,
  type StellarAccountStatus
} from "@/features/wallet/schemas/wallet.schema";

export const getAccountStatus = async (
  address: string,
  signal?: AbortSignal
): Promise<StellarAccountStatus> => {
  const normalizedAddress = StellarAddressSchema.parse(address);
  const response = await get<unknown>(
    `/v1/stellar/accounts/${encodeURIComponent(normalizedAddress)}`,
    {
      signal
    }
  );

  return StellarAccountStatusSchema.parse(response);
};

import { post } from "@/lib/api";

import {
  StellarTransactionRequestSchema,
  StellarTransactionResponseSchema,
  type StellarTransactionRequest,
  type StellarTransactionResponse
} from "@/features/wallet/schemas/wallet.schema";

export const submitTransaction = async (
  input: StellarTransactionRequest,
  signal?: AbortSignal
): Promise<StellarTransactionResponse> => {
  const body = StellarTransactionRequestSchema.parse(input);
  const response = await post<unknown, StellarTransactionRequest>(
    "/v1/stellar/transactions",
    body,
    {
      signal
    }
  );

  return StellarTransactionResponseSchema.parse(response);
};

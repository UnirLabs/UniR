import { post } from "@/lib/api";

import {
  SignInResponseSchema,
  StellarChallengeSchema,
  StellarLoginSchema,
  type StellarLoginValues
} from "@/features/auth/schemas/auth.schema";

export const getStellarChallenge = async (address: string) => {
  const response = await post<unknown, { address: string }>("/v1/auth/stellar/challenge", {
    address
  });

  return StellarChallengeSchema.parse(response);
};

export const stellarSignIn = async (payload: StellarLoginValues) => {
  const body = StellarLoginSchema.parse(payload);
  const response = await post<unknown, StellarLoginValues>("/v1/auth/stellar/login", body);

  return SignInResponseSchema.parse(response);
};

import { z } from "zod";

import { AuthSessionSchema } from "@/lib/auth-session";

export const StellarChallengeSchema = z.object({
  transaction: z.string().min(1),
  networkPassphrase: z.string().min(1)
});

export const StellarLoginSchema = z.object({
  transaction: z.string().min(1)
});

export const SignInResponseSchema = AuthSessionSchema;

export const RefreshTokenResponseSchema = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1),
  tokenExpires: z.number().int().positive()
});

export type StellarLoginValues = z.infer<typeof StellarLoginSchema>;

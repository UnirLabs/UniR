import { z } from "zod";

export const StellarAddressSchema = z.string().min(1);

const StellarNetworkSchema = z.enum(["TESTNET", "PUBLIC"]);

const StellarUsdcNetworkSchema = z.object({
  code: z.string().min(1),
  issuer: z.string().min(1),
  contractId: z.string().min(1),
  decimals: z.number().int().positive()
});

export const StellarNetworkResponseSchema = z.object({
  network: StellarNetworkSchema,
  networkPassphrase: z.string().min(1),
  explorerUrl: z.url(),
  usdc: StellarUsdcNetworkSchema,
  friendbotEnabled: z.boolean()
});

const StellarXlmStatusSchema = z.object({
  balance: z.string().min(1),
  minimumBalance: z.string().min(1)
});

const StellarUsdcStatusSchema = z.object({
  code: z.string().min(1),
  issuer: z.string().min(1),
  contractId: z.string().min(1),
  hasTrustline: z.boolean(),
  authorized: z.boolean(),
  balance: z.string().min(1)
});

export const StellarAccountStatusSchema = z.object({
  address: z.string().min(1),
  exists: z.boolean(),
  xlm: StellarXlmStatusSchema.nullable(),
  usdc: StellarUsdcStatusSchema,
  canReceiveUsdc: z.boolean(),
  explorerUrl: z.url()
});

export const StellarTrustlineResponseSchema = z.object({
  transaction: z.string().min(1),
  networkPassphrase: z.string().min(1)
});

export const StellarFundAccountResponseSchema = z
  .object({
    status: z.string().min(1),
    txHash: z.string().min(1)
  })
  .passthrough();

export const StellarTransactionRequestSchema = z.object({
  transaction: z.string().min(1)
});

export const StellarTransactionResponseSchema = z.object({
  hash: z.string().min(1),
  status: z.enum(["SUCCESS", "FAILED", "PENDING"]),
  ledger: z.number().int().optional(),
  explorerUrl: z.url()
});

export const SignAndSubmitInputSchema = z.object({
  transaction: z.string().min(1),
  networkPassphrase: z.string().min(1)
});

export type StellarNetworkResponse = z.infer<typeof StellarNetworkResponseSchema>;
export type StellarAccountStatus = z.infer<typeof StellarAccountStatusSchema>;
export type StellarTrustlineResponse = z.infer<typeof StellarTrustlineResponseSchema>;
export type StellarFundAccountResponse = z.infer<typeof StellarFundAccountResponseSchema>;
export type StellarTransactionRequest = z.infer<typeof StellarTransactionRequestSchema>;
export type StellarTransactionResponse = z.infer<typeof StellarTransactionResponseSchema>;
export type SignAndSubmitInput = z.infer<typeof SignAndSubmitInputSchema>;

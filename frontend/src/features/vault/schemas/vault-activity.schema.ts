import { StrKey } from "@stellar/stellar-sdk";
import { z } from "zod";

/** Base units / ledgers are decimal strings in the Vault API; never JS numbers. */
const unsignedDecimal = z.string().regex(/^\d+$/).pipe(z.coerce.bigint());

/** Same numeric enum as the backend `KeeperEventType`. */
export const VaultActivityType = { DEPOSIT: 1, REDEEM: 2, REDEEM_IN_KIND: 3 } as const;

export const VaultActivityItemSchema = z.object({
  eventId: z.string().min(1),
  type: z.number().int(),
  typeLabel: z.string(),
  /** `deposit(from: Address)` accepts accounts (G…) and contracts (C…, e.g. smart wallets). */
  investor: z
    .string()
    .refine((value) => StrKey.isValidEd25519PublicKey(value) || StrKey.isValidContract(value)),
  shares: unsignedDecimal,
  usdcAmount: unsignedDecimal.nullable(),
  txHash: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .nullable(),
  ledger: unsignedDecimal,
  createdAt: z.string()
});

export const VaultActivityResponseSchema = z.object({
  data: z.array(VaultActivityItemSchema),
  pagination: z
    .object({
      nextPage: z.number().int().positive().nullable().optional(),
      currentPage: z.number().int().positive().optional(),
      totalPages: z.number().int().nonnegative().optional(),
      totalRecords: z.number().int().nonnegative().optional()
    })
    .optional()
});

export type VaultActivityItem = z.infer<typeof VaultActivityItemSchema>;

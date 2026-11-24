import { z } from "zod";

/** Integer base units / ledgers are decimal strings in the Keeper API; never JS numbers. */
const decimal = z.string().regex(/^\d+$/).pipe(z.coerce.bigint());
const hash = z.string().regex(/^[a-f0-9]{64}$/);

export const KeeperIntentSchema = z.object({
  intentId: hash,
  triggerEvent: z.string(),
  side: z.number().int(),
  sideLabel: z.string(),
  legIndex: z.number().int().nonnegative(),
  tokenIn: z.string(),
  tokenOut: z.string(),
  amountIn: decimal,
  minOut: decimal,
  status: z.number().int().min(1).max(6),
  statusLabel: z.string(),
  txHash: hash.nullable(),
  amountOut: decimal.nullable(),
  explorerUrl: z.url().nullable(),
  /** Intent creation time (ISO). Optional: older backends omit it. */
  createdAt: z.string().optional()
});

export const KeeperIntentsResponseSchema = z.object({
  data: z.array(KeeperIntentSchema),
  pagination: z
    .object({
      totalRecords: z.number().int().nonnegative().optional(),
      nextPage: z.number().int().positive().nullable().optional(),
      currentPage: z.number().int().positive().optional(),
      totalPages: z.number().int().nonnegative().optional()
    })
    .optional()
});

export const KeeperStatusSchema = z.object({
  enabled: z.boolean(),
  ready: z.boolean(),
  readiness: z.string(),
  workerLiveness: z.string(),
  cursor: z.object({ lastLedger: decimal, updatedAt: z.string() }).nullable().optional(),
  latestEvent: z
    .object({
      txHash: hash.nullable(),
      ledger: decimal,
      processed: z.boolean()
    })
    .nullable()
    .optional()
});

export type KeeperIntent = z.infer<typeof KeeperIntentSchema>;
export type KeeperStatus = z.infer<typeof KeeperStatusSchema>;

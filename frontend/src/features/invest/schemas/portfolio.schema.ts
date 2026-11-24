import { z } from "zod";

/** Integer base units / ledgers are decimal strings in the Portfolio API; never JS numbers. */
const unsignedDecimal = z.string().regex(/^\d+$/).pipe(z.coerce.bigint());
const signedDecimal = z
  .string()
  .regex(/^-?\d+$/)
  .pipe(z.coerce.bigint());
const hash = z.string().regex(/^[a-f0-9]{64}$/);

export const PortfolioPayoutSchema = z.object({
  token: z.string().min(1),
  amount: unsignedDecimal
});

export const PortfolioIndexingSchema = z.object({
  enabled: z.boolean(),
  indexedThroughLedger: unsignedDecimal.nullable()
});

export const PortfolioEventSchema = z.object({
  eventId: z.string().min(1),
  type: z.number().int(),
  typeLabel: z.string(),
  txHash: hash.nullable(),
  ledger: unsignedDecimal,
  shares: unsignedDecimal,
  usdcAmount: unsignedDecimal.nullable(),
  payouts: z.array(PortfolioPayoutSchema).nullable(),
  createdAt: z.string()
});

export const PortfolioSchema = z.object({
  address: z.string().min(1),
  vault: z.string().min(1),
  sharesFromEvents: unsignedDecimal,
  totalDepositedUsdc: unsignedDecimal,
  totalRedeemedUsdc: unsignedDecimal,
  costBasisUsdc: unsignedDecimal,
  realizedPnlUsdc: signedDecimal,
  inKindShares: unsignedDecimal,
  inKindPayouts: z.array(PortfolioPayoutSchema),
  basisIncomplete: z.boolean(),
  firstDepositLedger: unsignedDecimal.nullable(),
  lastEventLedger: unsignedDecimal.nullable(),
  indexing: PortfolioIndexingSchema,
  events: z.array(PortfolioEventSchema)
});

export type PortfolioPayout = z.infer<typeof PortfolioPayoutSchema>;
export type PortfolioIndexing = z.infer<typeof PortfolioIndexingSchema>;
export type PortfolioEvent = z.infer<typeof PortfolioEventSchema>;
export type Portfolio = z.infer<typeof PortfolioSchema>;

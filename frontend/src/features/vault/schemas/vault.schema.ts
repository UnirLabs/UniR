import { StrKey } from "@stellar/stellar-sdk";
import { z } from "zod";

const address = z
  .string()
  .refine((value) => StrKey.isValidContract(value) || StrKey.isValidEd25519PublicKey(value));
// Never coerce a JS number: i128/u64 values could already have lost precision.
const integer = z.union([z.bigint(), z.string().regex(/^-?\d+$/)]).pipe(z.coerce.bigint());
const amount = integer.refine((value) => value >= 0n);
export const VaultConfigSchema = z.object({
  admin: address,
  usdc: address,
  oracle: address,
  max_price_age_secs: amount,
  paused: z.boolean()
});
export const ConstituentsSchema = z
  .array(
    z.object({
      token: address,
      feed_id: z.number().int().nonnegative(),
      weight_bps: z.number().int().min(1).max(10000),
      decimals: z.number().int().min(0).max(18)
    })
  )
  .min(1)
  .max(10);
export const NavSchema = z.object({
  usdc_balance: amount,
  holdings: z.array(
    z.object({
      token: address,
      feed_id: z.number().int().nonnegative(),
      balance: amount,
      price: integer.refine((value) => value > 0n),
      exponent: z.number().int().min(-18).max(18),
      value: amount,
      timestamp_us: amount
    })
  ),
  total_value: amount,
  total_supply: amount,
  nav_per_share: amount,
  price_timestamp_us: amount
});
export const ShareBalanceSchema = amount;
export const OraclePriceSourceSchema = z.enum(["yahoo", "fixed", "fallback"]);
export const OraclePriceFeedSchema = z.object({
  code: z.string().min(1),
  feedId: z.number().int().nonnegative(),
  price: integer.refine((value) => value > 0n),
  exponent: z.number().int().min(-18).max(18),
  quotedAt: z.string().min(1),
  stale: z.boolean()
});
export const OraclePricesSchema = z.object({
  source: OraclePriceSourceSchema,
  fetchedAt: z.string().min(1),
  feeds: z.array(OraclePriceFeedSchema).min(1)
});
export type VaultConfig = z.infer<typeof VaultConfigSchema>;
export type Constituent = z.infer<typeof ConstituentsSchema>[number];
export type OraclePriceSource = z.infer<typeof OraclePriceSourceSchema>;
export type OraclePriceFeed = z.infer<typeof OraclePriceFeedSchema>;
export type OraclePrices = z.infer<typeof OraclePricesSchema>;

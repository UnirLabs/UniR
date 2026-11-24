import { z } from "zod";

/** Base units are decimal strings in the Vault API; never JS numbers. */
const unsignedDecimal = z.string().regex(/^\d+$/).pipe(z.coerce.bigint());
const signedDecimal = z
  .string()
  .regex(/^-?\d+$/)
  .pipe(z.coerce.bigint());
/** ISO-8601 timestamp → epoch milliseconds. */
const isoTime = z
  .string()
  .refine((value) => !Number.isNaN(Date.parse(value)), "Invalid timestamp")
  .transform((value) => Date.parse(value));

export const NAV_RANGES = ["1D", "1W", "1M", "3M", "ALL"] as const;
export const NavRangeSchema = z.enum(NAV_RANGES);

const NavHistoryPointSchema = z.object({
  t: isoTime,
  navPerShare: unsignedDecimal,
  totalValue: unsignedDecimal.nullable()
});

export const NavHistorySchema = z.object({
  vault: z.string().min(1),
  range: NavRangeSchema,
  launchAt: z.string().nullable(),
  points: z.array(NavHistoryPointSchema),
  stats: z.object({
    change: z.object({ abs: signedDecimal, bps: z.number().int().nullable() }),
    apyBps: z.number().int().nullable(),
    apyWindowDays: z.number().int().nonnegative().nullable(),
    depositors: z.number().int().nonnegative(),
    latest: NavHistoryPointSchema.nullable()
  })
});

export type NavRange = z.infer<typeof NavRangeSchema>;
export type NavHistory = z.infer<typeof NavHistorySchema>;

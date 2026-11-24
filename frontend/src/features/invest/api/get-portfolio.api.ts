import { StrKey } from "@stellar/stellar-sdk";

import { get } from "@/lib/api";

import { PortfolioSchema, type Portfolio } from "@/features/invest/schemas/portfolio.schema";

/** Public, read-only portfolio summary computed from indexed vault events. */
export async function getPortfolio(address: string): Promise<Portfolio> {
  if (!StrKey.isValidEd25519PublicKey(address)) {
    throw new Error("Invalid Stellar public address.");
  }
  const response = await get<unknown>(`/v1/portfolio/${encodeURIComponent(address)}`);
  return PortfolioSchema.parse(response);
}

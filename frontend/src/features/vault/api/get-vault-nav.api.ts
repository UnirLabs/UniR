import { nativeToScVal } from "@stellar/stellar-sdk";

import { contractsConfig } from "@/config/contracts.config";

import { getMockPrices } from "@/features/vault/api/get-mock-prices.api";
import { getVaultConfig } from "@/features/vault/api/get-vault-config.api";
import { simulateRead } from "@/features/vault/api/soroban-read.api";
import { encodeLazerPayload, mockPrices } from "@/features/vault/lib/lazer-payload";
import { NavSchema } from "@/features/vault/schemas/vault.schema";

export async function getVaultNav() {
  // Re-check the oracle even on a manual NAV refresh (admin can change it).
  const { constituents } = await getVaultConfig();
  const prices = await getMockPrices();
  const timestamp = BigInt(Date.now() - 2000) * 1000n;
  const payload = encodeLazerPayload(
    timestamp,
    mockPrices(timestamp, contractsConfig.feeds, prices)
  );
  const read = await simulateRead(contractsConfig.vault, "nav", [
    nativeToScVal(payload, { type: "bytes" })
  ]);
  const nav = NavSchema.parse(read.value);
  return {
    nav,
    constituents,
    ledger: read.ledger,
    readAt: read.readAt,
    priceSource: prices.source,
    priceStale: prices.feeds.some((feed) => feed.stale),
    priceFetchedAt: prices.fetchedAt
  };
}

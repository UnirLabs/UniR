import { contractsConfig } from "@/config/contracts.config";

import { simulateRead } from "@/features/vault/api/soroban-read.api";
import { ConstituentsSchema, VaultConfigSchema } from "@/features/vault/schemas/vault.schema";

export async function getVaultConfig() {
  const [configRead, basketRead] = await Promise.all([
    simulateRead(contractsConfig.vault, "config"),
    simulateRead(contractsConfig.vault, "constituents")
  ]);
  const config = VaultConfigSchema.parse(configRead.value);
  const constituents = ConstituentsSchema.parse(basketRead.value);
  if (config.oracle !== contractsConfig.oracle || config.usdc !== contractsConfig.usdc) {
    throw new Error("The vault configuration differs from the expected deployment.");
  }
  if (
    constituents.length !== contractsConfig.feeds.length ||
    constituents.some(
      (item) =>
        !contractsConfig.feeds.some(
          (feed) => feed.token === item.token && feed.feedId === item.feed_id
        )
    )
  ) {
    throw new Error("The vault configuration differs from the expected deployment.");
  }
  return {
    config,
    constituents,
    ledger: configRead.ledger,
    basketLedger: basketRead.ledger,
    readAt: Math.max(configRead.readAt, basketRead.readAt)
  };
}

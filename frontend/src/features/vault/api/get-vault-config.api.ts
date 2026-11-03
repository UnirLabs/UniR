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
    throw new Error(
      "The live oracle or USDC contract differs from the reviewed deployment. Verify the manifest before using mock prices."
    );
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
    throw new Error("The live basket differs from the reviewed Week 1 deployment.");
  }
  return {
    config,
    constituents,
    ledger: configRead.ledger,
    basketLedger: basketRead.ledger,
    readAt: Math.max(configRead.readAt, basketRead.readAt)
  };
}

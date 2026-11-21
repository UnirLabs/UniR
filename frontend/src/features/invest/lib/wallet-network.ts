import { contractsConfig } from "@/config/contracts.config";

import { getWalletNetwork } from "@/lib/stellar-wallet";

/** Throws when the selected wallet reports a network other than the vault's Testnet. */
export async function assertWalletNetwork(): Promise<void> {
  const passphrase = await getWalletNetwork();
  if (passphrase && passphrase !== contractsConfig.networkPassphrase) {
    throw new Error("Your wallet is on a different network. Switch it to Stellar Testnet.");
  }
}

import { Address, StrKey } from "@stellar/stellar-sdk";

import { contractsConfig } from "@/config/contracts.config";

import { simulateRead } from "@/features/vault/api/soroban-read.api";
import { ShareBalanceSchema } from "@/features/vault/schemas/vault.schema";

export async function getShareBalance(address: string) {
  if (!StrKey.isValidEd25519PublicKey(address)) throw new Error("Invalid wallet address.");
  const read = await simulateRead(contractsConfig.vault, "balance", [
    new Address(address).toScVal()
  ]);
  return {
    balance: ShareBalanceSchema.parse(read.value),
    ledger: read.ledger,
    readAt: read.readAt
  };
}

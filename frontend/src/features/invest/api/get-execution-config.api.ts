import { StrKey } from "@stellar/stellar-sdk";
import { z } from "zod";

import { contractsConfig } from "@/config/contracts.config";

import { simulateRead } from "@/features/vault/api/soroban-read.api";

const ExecutionConfigSchema = z
  .object({
    asset_manager: z.string().refine(StrKey.isValidContract),
    keeper: z.string().refine(StrKey.isValidEd25519PublicKey),
    reserve_bps: z.number().int().min(0).max(10_000),
    max_slippage_bps: z.number().int().min(0).max(10_000)
  })
  .nullable();

/** Unsigned `execution_config()` read: the Keeper's USDC reserve target and slippage bound. */
export async function getExecutionConfig() {
  const read = await simulateRead(contractsConfig.vault, "execution_config");
  const execution = ExecutionConfigSchema.parse(read.value ?? null);
  if (
    execution &&
    (execution.asset_manager !== contractsConfig.mockSodax ||
      execution.keeper !== contractsConfig.keeper)
  ) {
    throw new Error("The vault execution configuration differs from the expected deployment.");
  }
  return execution;
}

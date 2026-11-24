import { contractsConfig } from "@/config/contracts.config";
import { env } from "@/env";

const scope = ["invest", env.NEXT_PUBLIC_STELLAR_RPC_URL, contractsConfig.vault] as const;
export const investKeys = {
  all: () => scope,
  account: (address: string) => [...scope, "account", address] as const,
  portfolio: (address: string) => [...scope, "portfolio", address] as const,
  execution: () => [...scope, "execution"] as const,
  keeperIntents: (txHash: string) => ["invest", "keeper", "intents", txHash] as const
};

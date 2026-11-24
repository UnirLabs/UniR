import { contractsConfig } from "@/config/contracts.config";
import { env } from "@/env";

const scope = [
  "vault",
  env.NEXT_PUBLIC_STELLAR_NETWORK,
  env.NEXT_PUBLIC_STELLAR_RPC_URL,
  contractsConfig.vault
] as const;
export const vaultKeys = {
  config: () => [...scope, "config"] as const,
  nav: () => [...scope, "nav"] as const,
  prices: () => [...scope, "prices"] as const,
  navHistory: (range: string) => [...scope, "nav-history", range] as const,
  activityAll: () => [...scope, "activity"] as const,
  activity: (stream: string, page: number) => [...scope, "activity", stream, page] as const,
  balance: (address: string) => [...scope, "balance", address] as const
};

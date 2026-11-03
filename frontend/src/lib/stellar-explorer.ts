import { env } from "@/env";

export type StellarExplorerResource = "tx" | "account" | "contract";

export const getStellarExplorerUrl = (
  resource: StellarExplorerResource,
  id: string,
  network: "TESTNET" | "PUBLIC" = env.NEXT_PUBLIC_STELLAR_NETWORK
): string =>
  `https://stellar.expert/explorer/${network === "PUBLIC" ? "public" : "testnet"}/${resource}/${encodeURIComponent(id)}`;

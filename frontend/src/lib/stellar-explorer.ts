import { env } from "@/env";

export type StellarExplorerResource = "tx" | "account" | "contract";

export type StellarExplorerUrl = Readonly<Record<StellarExplorerResource, (id: string) => string>>;

const explorerBaseUrl =
  env.NEXT_PUBLIC_STELLAR_NETWORK === "PUBLIC"
    ? "https://stellar.expert/explorer/public"
    : "https://stellar.expert/explorer/testnet";

const createExplorerUrl = (resource: StellarExplorerResource, id: string): string =>
  `${explorerBaseUrl}/${resource}/${encodeURIComponent(id)}`;

export const stellarExplorer: StellarExplorerUrl = {
  tx: (id) => createExplorerUrl("tx", id),
  account: (id) => createExplorerUrl("account", id),
  contract: (id) => createExplorerUrl("contract", id)
};

export const getStellarExplorerUrl = (resource: StellarExplorerResource, id: string): string =>
  stellarExplorer[resource](id);

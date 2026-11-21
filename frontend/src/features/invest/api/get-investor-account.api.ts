import { Asset, Keypair, StrKey, xdr } from "@stellar/stellar-sdk";

import { contractsConfig } from "@/config/contracts.config";

import { assertRpcNetwork, investorRpc } from "@/features/invest/api/soroban-tx.api";

const AUTHORIZED_FLAG = 1;

type InvestorTrustline = {
  code: string;
  token: string;
  asset: Asset;
  exists: boolean;
  authorized: boolean;
  balance: bigint;
};
type InvestorAccount = {
  address: string;
  exists: boolean;
  xlm: bigint;
  usdc: InvestorTrustline;
  stocks: InvestorTrustline[];
  ledger: number;
  readAt: number;
};

export const usdcAsset = () => new Asset(contractsConfig.usdcCode, contractsConfig.usdcIssuer);
const stockAssets = () =>
  contractsConfig.feeds.map((feed) => ({
    code: feed.code,
    token: feed.token,
    asset: new Asset(feed.code, contractsConfig.stockIssuer)
  }));

/** One batched getLedgerEntries read: account + USDC + four stock trustlines. Unsigned. */
export async function getInvestorAccount(address: string): Promise<InvestorAccount> {
  if (!StrKey.isValidEd25519PublicKey(address)) throw new Error("Invalid wallet address.");
  await assertRpcNetwork();
  const accountId = Keypair.fromPublicKey(address).xdrAccountId();
  const accountKey = xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId }));
  const assets = [
    { code: contractsConfig.usdcCode, token: contractsConfig.usdc, asset: usdcAsset() },
    ...stockAssets()
  ];
  const lineKeys = assets.map(({ asset }) =>
    xdr.LedgerKey.trustline(
      new xdr.LedgerKeyTrustLine({ accountId, asset: asset.toTrustLineXDRObject() })
    )
  );
  const response = await investorRpc.getLedgerEntries(accountKey, ...lineKeys);
  const byKey = new Map(response.entries.map((entry) => [entry.key.toXDR("base64"), entry.val]));
  const account = byKey.get(accountKey.toXDR("base64"));
  const lines = assets.map(({ code, token, asset }, index): InvestorTrustline => {
    const value = byKey.get(lineKeys[index].toXDR("base64"));
    if (value?.type !== "trustline") {
      return { code, token, asset, exists: false, authorized: false, balance: 0n };
    }
    const line = value.trustLine;
    return {
      code,
      token,
      asset,
      exists: true,
      authorized: (line.flags & AUTHORIZED_FLAG) === AUTHORIZED_FLAG,
      balance: BigInt(line.balance)
    };
  });
  return {
    address,
    exists: account?.type === "account",
    xlm: account?.type === "account" ? BigInt(account.account.balance) : 0n,
    usdc: lines[0],
    stocks: lines.slice(1),
    ledger: response.latestLedger,
    readAt: Date.now()
  };
}

export async function fundWithFriendbot(address: string): Promise<void> {
  if (!StrKey.isValidEd25519PublicKey(address)) throw new Error("Invalid wallet address.");
  const response = await fetch(
    `https://friendbot.stellar.org/?addr=${encodeURIComponent(address)}`,
    { signal: AbortSignal.timeout(30_000) }
  );
  if (!response.ok) throw new Error("Friendbot could not fund this account. Try again later.");
}

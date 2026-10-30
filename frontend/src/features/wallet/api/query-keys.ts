export const walletKeys = {
  all: ["wallet"] as const,
  network: () => [...walletKeys.all, "network"] as const,
  accounts: () => [...walletKeys.all, "accounts"] as const,
  accountStatus: (address: string) => [...walletKeys.accounts(), address] as const,
  fundAccount: () => [...walletKeys.all, "fund-account"] as const,
  addUsdcTrustline: () => [...walletKeys.all, "add-usdc-trustline"] as const,
  signAndSubmit: () => [...walletKeys.all, "sign-and-submit"] as const
};

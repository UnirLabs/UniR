export const routes = {
  home: "/",
  howItWorks: "/#how-it-works",
  vault: "/vault",
  vaultDeposit: "/vault?action=deposit",
  vaultRedeem: "/vault?action=redeem",
  portfolio: "/portfolio",
  signIn: "/sign-in",
  dashboard: { me: "/dashboard/me", wallet: "/dashboard/wallet" }
} as const;

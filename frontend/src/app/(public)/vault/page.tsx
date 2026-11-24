import type { Metadata } from "next";

import { VaultOverview } from "@/features/vault";

export const metadata: Metadata = {
  title: "uIDX Vault",
  description:
    "NAV per share history, APY, holdings and activity of the UniR uIDX index vault. Deposit USDC or redeem uIDX.",
  alternates: { canonical: "/vault" }
};
export default function VaultPage() {
  return <VaultOverview />;
}

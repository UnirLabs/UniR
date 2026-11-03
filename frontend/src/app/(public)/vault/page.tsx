import type { Metadata } from "next";

import { VaultOverview } from "@/features/vault";

export const metadata: Metadata = {
  title: "Week 1 vault",
  description:
    "Read-only UniR Testnet vault, Mock Pyth NAV simulation and Week 1 verification evidence.",
  alternates: { canonical: "/vault" }
};
export default function VaultPage() {
  return <VaultOverview />;
}

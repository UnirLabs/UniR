import type { Metadata } from "next";

import { VaultOverview } from "@/features/vault";

export const metadata: Metadata = {
  title: "Vault",
  description: "Live composition, holdings and NAV of the UniR index vault.",
  alternates: { canonical: "/vault" }
};
export default function VaultPage() {
  return <VaultOverview />;
}

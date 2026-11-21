import type { Metadata } from "next";

import { InvestOverview } from "@/features/invest";

export const metadata: Metadata = {
  title: "Invest",
  description: "Deposit USDC into the UniR index vault and receive uIDX shares at on-chain NAV.",
  alternates: { canonical: "/invest" }
};
export default function InvestPage() {
  return <InvestOverview />;
}

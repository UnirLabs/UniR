import type { Metadata } from "next";

import { PortfolioOverview } from "@/features/invest";

export const metadata: Metadata = {
  title: "Portfolio",
  description: "Your uIDX position, value over time, cost basis and profit/loss at live NAV.",
  alternates: { canonical: "/portfolio" }
};
export default function PortfolioPage() {
  return <PortfolioOverview />;
}

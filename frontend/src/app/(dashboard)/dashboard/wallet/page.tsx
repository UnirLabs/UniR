import type { ReactElement } from "react";
import type { Metadata } from "next";

import { WalletStatusCard } from "@/features/wallet";

export const metadata: Metadata = {
  title: "Wallet"
};

export default function DashboardWalletPage(): ReactElement {
  return <WalletStatusCard />;
}

import { redirect } from "next/navigation";

import { routes } from "@/config/routes";

/** Legacy route: investing now happens on the vault page. */
export default function InvestPage() {
  redirect(routes.vaultDeposit);
}

import type { SiteConfig } from "@/types/site-config.types";
import { env } from "@/env";

export const siteConfig: SiteConfig = {
  name: "UniR",
  description:
    "One strategy. One index. Explore UniR’s oracle-priced equity vault on Stellar Testnet.",
  url: env.NEXT_PUBLIC_SITE_URL,
  author: "Zen Nguyen",
  locale: "en",
  themeColor: "#ffffff",
  keywords: ["UniR", "Stellar", "Soroban", "index vault", "testnet"],
  social: { github: "https://github.com/UnirLabs" }
};

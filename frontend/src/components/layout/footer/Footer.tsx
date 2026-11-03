import Link from "next/link";

import { siteConfig } from "@/config/site.config";

export function Footer() {
  return (
    <footer className="border-t">
      <div className="container flex max-w-6xl flex-wrap items-center justify-between gap-4 py-8 text-sm text-muted-foreground">
        <p>
          <span className="font-semibold text-foreground">UniR</span> · Stellar Testnet only · No
          real funds
        </p>
        <Link
          href={siteConfig.social.github}
          target="_blank"
          rel="noopener noreferrer"
          className="underline underline-offset-4"
        >
          GitHub ↗
        </Link>
      </div>
    </footer>
  );
}

import Link from "next/link";

import { siteConfig } from "@/config/site.config";

import { BrandMark } from "@/components/shared";

export function Footer() {
  return (
    <footer className="border-t">
      <div className="container flex max-w-6xl flex-wrap items-center justify-between gap-4 py-8 text-sm text-muted-foreground">
        <p className="flex items-center gap-2">
          <BrandMark size="sm" />
          <span className="font-extrabold tracking-tight text-foreground">
            Uni<span className="text-brand">R</span>
          </span>
          <span>· Built on Stellar</span>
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

import Link from "next/link";

import { routes } from "@/config/routes";

import { BrandLogo } from "@/components/shared";
import { SignInForm } from "@/features/auth";

export default function SignInPage() {
  return (
    <main className="container flex min-h-screen flex-col items-center justify-center gap-6 py-16">
      <Link
        href={routes.home}
        className="rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
      >
        <BrandLogo size="lg" />
      </Link>
      <SignInForm />
      <Link
        href={routes.vault}
        className="text-sm text-muted-foreground underline underline-offset-4"
      >
        Browse the vault without signing in →
      </Link>
    </main>
  );
}

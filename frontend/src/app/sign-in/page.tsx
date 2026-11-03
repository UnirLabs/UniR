import Link from "next/link";

import { routes } from "@/config/routes";

import { SignInForm } from "@/features/auth";

export default function SignInPage() {
  return (
    <main className="container flex min-h-screen flex-col items-center justify-center gap-6 py-16">
      <Link href={routes.home} className="text-2xl font-semibold tracking-tight">
        UniR
      </Link>
      <SignInForm />
      <Link
        href={routes.vault}
        className="text-sm text-muted-foreground underline underline-offset-4"
      >
        Explore the public vault without signing in →
      </Link>
    </main>
  );
}

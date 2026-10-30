import Link from "next/link";

import { routes } from "@/config/routes";

import { Button } from "@/ui";

export function AuthForm() {
  return (
    <section className="col-span-3 mt-16 space-y-5 lg:col-span-1">
      <div className="space-y-2">
        <h2 className="text-lg font-semibold">Join with your Stellar wallet</h2>
        <p className="text-sm text-muted-foreground">
          Sign in securely with a SEP-10 wallet challenge.
        </p>
      </div>
      <Button asChild className="w-full">
        <Link href={routes.signIn}>Connect wallet</Link>
      </Button>
    </section>
  );
}

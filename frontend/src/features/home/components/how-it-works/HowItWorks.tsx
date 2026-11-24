import Link from "next/link";

import { routes } from "@/config/routes";

const steps = [
  {
    title: "Deposit USDC",
    body: "The vault pulls USDC through its Stellar Asset Contract."
  },
  {
    title: "Price the NAV",
    body: "Vault holdings are valued on-chain using oracle price feeds."
  },
  {
    title: "Mint uIDX",
    body: "SEP-41 shares are issued instantly at the pre-deposit NAV."
  },
  {
    title: "Execute the basket",
    body: "A keeper allocates deposits across the basket constituents."
  },
  {
    title: "Redeem shares",
    body: "Burn shares for idle USDC, or explicitly redeem assets in-kind."
  }
];
export function HowItWorks() {
  return (
    <section id="how-it-works" className="scroll-mt-24 border-t bg-muted/20 py-16">
      <div className="container max-w-6xl space-y-10">
        <div className="max-w-2xl space-y-3">
          <p className="text-xs font-semibold tracking-widest text-muted-foreground uppercase">
            From assets to a strategy
          </p>
          <h2 className="text-3xl font-semibold tracking-tight">How UniR works</h2>
          <p className="text-muted-foreground">
            From a USDC deposit to a diversified index position, all on-chain.
          </p>
        </div>
        <ol className="grid gap-5 sm:grid-cols-2 lg:grid-cols-5">
          {steps.map((step, index) => (
            <li
              key={step.title}
              className="flex flex-col rounded-xl border bg-background p-5 transition-colors hover:border-primary/40"
            >
              <span className="w-fit rounded-full bg-primary/10 px-2.5 py-1 font-mono text-xs text-primary">
                0{index + 1}
              </span>
              <h3 className="mt-4 font-semibold">{step.title}</h3>
              <p className="mt-2 flex-1 text-sm leading-relaxed text-muted-foreground">
                {step.body}
              </p>
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <Link
            href={routes.vault}
            className="inline-block text-sm font-medium text-primary underline underline-offset-4"
          >
            Explore the vault →
          </Link>
          <Link
            href={routes.portfolio}
            className="inline-block text-sm font-medium text-muted-foreground underline underline-offset-4 hover:text-foreground"
          >
            Track your portfolio
          </Link>
        </div>
      </div>
    </section>
  );
}

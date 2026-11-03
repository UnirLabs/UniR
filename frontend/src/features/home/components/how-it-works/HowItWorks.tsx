import Link from "next/link";

import { routes } from "@/config/routes";

const steps = [
  {
    title: "Deposit USDC",
    body: "The vault pulls USDC through its Stellar Asset Contract.",
    status: "Week 1 · Contract verified"
  },
  {
    title: "Price the NAV",
    body: "Custody balances are valued on-chain using Mock Pyth updates.",
    status: "Week 1 · Contract verified"
  },
  {
    title: "Mint uIDX",
    body: "SEP-41 shares are issued instantly at the pre-deposit NAV.",
    status: "Week 1 · Contract verified"
  },
  {
    title: "Execute the basket",
    body: "A keeper will dispatch mock swaps into basket constituents.",
    status: "Week 2 · Coming next"
  },
  {
    title: "Redeem shares",
    body: "Burn shares for idle USDC, or explicitly redeem assets in-kind.",
    status: "Week 1 · Contract verified"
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
            Follow the lifecycle. Week 1 proves the vault and valuation contracts; execution and
            investor controls come next.
          </p>
        </div>
        <ol className="grid gap-5 sm:grid-cols-2 lg:grid-cols-5">
          {steps.map((step, index) => (
            <li key={step.title} className="flex flex-col rounded-xl border bg-background p-5">
              <span className="font-mono text-xs text-muted-foreground">0{index + 1}</span>
              <h3 className="mt-4 font-semibold">{step.title}</h3>
              <p className="mt-2 flex-1 text-sm leading-relaxed text-muted-foreground">
                {step.body}
              </p>
              <p className="mt-5 border-t pt-3 text-xs font-medium">{step.status}</p>
            </li>
          ))}
        </ol>
        <div className="grid gap-4 rounded-xl border bg-background p-6 md:grid-cols-3">
          <div>
            <h3 className="font-medium">Week 1 · Verified on Testnet</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              Core vault, mock oracle, unit and integration tests.
            </p>
          </div>
          <div>
            <h3 className="font-medium">Week 2 · Upcoming</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              Mock SODAX adapter and keeper swap dispatch.
            </p>
          </div>
          <div>
            <h3 className="font-medium">Week 3 · Upcoming</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              Deposit/redeem UI and execution tracking.
            </p>
          </div>
        </div>
        <Link
          href={routes.vault + "#evidence"}
          className="inline-block text-sm font-medium underline underline-offset-4"
        >
          Inspect the Week 1 evidence →
        </Link>
      </div>
    </section>
  );
}

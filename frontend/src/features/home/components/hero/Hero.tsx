import Link from "next/link";

import { ArrowUpRight, Layers3 } from "lucide-react";

import { routes } from "@/config/routes";

import { Button } from "@/ui";

export function Hero() {
  return (
    <section className="relative isolate container grid max-w-6xl items-center gap-12 py-16 md:grid-cols-[1.4fr_1fr] md:py-24">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_75%_30%,var(--brand),transparent_65%),radial-gradient(ellipse_at_15%_80%,var(--gold),transparent_55%)] [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_75%)] opacity-[0.07] dark:opacity-[0.12]"
      />
      <div className="space-y-7">
        <p className="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium">
          <span className="size-2 rounded-full bg-gold" />
          Tokenized equity index on Stellar
        </p>
        <h1 className="max-w-2xl text-5xl leading-[1.08] font-semibold tracking-tight md:text-6xl">
          One strategy.
          <br />
          <span className="text-gold-gradient">One index.</span>
        </h1>
        <p className="max-w-lg text-lg leading-relaxed text-muted-foreground">
          UniR turns a basket of tokenized equities into a single index strategy on Stellar. Deposit
          USDC, receive uIDX shares priced at on-chain NAV, and redeem anytime.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button asChild size="lg">
            <Link href={routes.vaultDeposit}>
              Invest in 1 click <ArrowUpRight aria-hidden="true" />
            </Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link href={routes.vault}>View live vault</Link>
          </Button>
        </div>
      </div>
      <div className="rounded-2xl border border-primary/20 bg-muted/30 p-6 md:p-8">
        <div className="mb-8 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium tracking-widest text-muted-foreground uppercase">
              Target strategy
            </p>
            <h2 className="mt-2 text-lg font-semibold">Equal-weight equity basket</h2>
          </div>
          <Layers3 className="size-7 text-muted-foreground" aria-hidden="true" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          {[
            ["AAPL", "Apple"],
            ["NVDA", "Nvidia"],
            ["TSLA", "Tesla"],
            ["SPY", "S&P 500 ETF"]
          ].map(([code, name]) => (
            <div key={code} className="rounded-xl border bg-background p-4">
              <div className="flex justify-between gap-2">
                <p className="font-semibold">{code}</p>
                <span className="text-sm text-muted-foreground">25%</span>
              </div>
              <p className="mt-2 text-xs text-muted-foreground">{name}</p>
              <div aria-hidden="true" className="mt-4 h-1 overflow-hidden rounded-full bg-gold/10">
                <div className="h-full w-1/4 rounded-full bg-linear-to-r from-gold to-gold-light" />
              </div>
            </div>
          ))}
        </div>
        <div className="mt-6 border-t pt-5">
          <p className="font-mono text-sm text-primary">USDC → NAV → uIDX</p>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            Target weights for the index strategy.
          </p>
        </div>
      </div>
    </section>
  );
}

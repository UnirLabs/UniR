import Link from "next/link";

import { ArrowUpRight, Layers3 } from "lucide-react";

import { routes } from "@/config/routes";

import { Button } from "@/ui";

export function Hero() {
  return (
    <section className="container grid max-w-6xl items-center gap-12 py-16 md:grid-cols-[1.4fr_1fr] md:py-24">
      <div className="space-y-7">
        <p className="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium">
          <span className="size-2 rounded-full bg-emerald-600" />
          Week 1 contracts · verified on Testnet
        </p>
        <h1 className="max-w-2xl text-5xl leading-[1.08] font-semibold tracking-tight md:text-6xl">
          One strategy.
          <br />
          <span className="text-muted-foreground">One index.</span>
        </h1>
        <p className="max-w-lg text-lg leading-relaxed text-muted-foreground">
          UniR turns a basket of tokenized equities into a single index strategy on Stellar. Explore
          the foundation: USDC deposits, on-chain NAV pricing, instant shares and redemption.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button asChild size="lg">
            <Link href={routes.vault}>
              View live vault <ArrowUpRight aria-hidden="true" />
            </Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link href={routes.signIn}>Connect wallet</Link>
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Read-only demo. Testnet assets and fabricated oracle prices. No real funds.
        </p>
      </div>
      <div className="rounded-2xl border bg-muted/30 p-6 md:p-8">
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
              <p className="mt-2 text-xs text-muted-foreground">{name} · mock asset</p>
            </div>
          ))}
        </div>
        <div className="mt-6 border-t pt-5">
          <p className="font-mono text-sm">USDC → NAV → uIDX</p>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            Weights describe the strategy, not current holdings. Basket execution is planned for
            Week 2.
          </p>
        </div>
      </div>
    </section>
  );
}

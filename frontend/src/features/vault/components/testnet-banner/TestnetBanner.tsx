import { TriangleAlert } from "lucide-react";

export function TestnetBanner() {
  return (
    <aside
      aria-label="Testnet safety notice"
      className="flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm leading-relaxed"
    >
      <TriangleAlert
        className="mt-0.5 size-5 shrink-0 text-amber-700 dark:text-amber-400"
        aria-hidden="true"
      />
      <div>
        <p className="font-semibold">TESTNET ONLY · MOCK ORACLE · READ-ONLY DEMO</p>
        <p className="mt-1 text-muted-foreground">
          Prices are fabricated at $100 per stock, not market quotes. Mock Pyth skips signature
          verification; anyone can fabricate a price. Mock stocks are not Robinhood/SODAX assets. No
          real funds. Not audited.
        </p>
      </div>
    </aside>
  );
}

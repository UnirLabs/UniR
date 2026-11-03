import { ExplorerLink } from "@/components/shared";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/ui";
import { week1Evidence as evidence } from "@/features/vault/data/week1-evidence";

export function EvidenceCard() {
  return (
    <Card id="evidence">
      <CardHeader>
        <CardTitle>Week 1 verification</CardTitle>
        <CardDescription>
          Historical evidence · {evidence.date} · not current balances or a new test run
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {[
            [evidence.tests, "Contract tests"],
            [evidence.assertions, "Smoke assertions"],
            [evidence.transactions, "Confirmed transactions"],
            [evidence.negativeSimulations, "Negative simulations"]
          ].map(([value, label]) => (
            <div key={label}>
              <dd className="text-2xl font-semibold tabular-nums">{value}</dd>
              <dt className="mt-1 text-sm text-muted-foreground">{label}</dt>
            </div>
          ))}
        </dl>
        <ol className="divide-y">
          {evidence.milestones.map((milestone, index) => (
            <li key={milestone.title} className="grid gap-2 py-4 md:grid-cols-[1fr_2fr]">
              <h3 className="font-medium">
                {index + 1}. {milestone.title}
              </h3>
              <div className="space-y-2">
                <p className="text-sm text-muted-foreground">{milestone.result}</p>
                <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs">
                  {milestone.proof.map((proof) => (
                    <ExplorerLink
                      key={proof.hash}
                      type="tx"
                      id={proof.hash}
                      network="TESTNET"
                      aria-label={proof.label + " transaction on Stellar Expert"}
                    >
                      {proof.label} ↗
                    </ExplorerLink>
                  ))}
                </div>
              </div>
            </li>
          ))}
        </ol>
        <p className="text-sm text-muted-foreground">
          The ninth transaction created{" "}
          <ExplorerLink type="tx" id={evidence.trustlines} network="TESTNET">
            investor stock trustlines ↗
          </ExplorerLink>
          . Rejected cases (stale/older prices, liquidity, slippage and rounding loss) were
          simulation-only; no failed transactions were submitted.
        </p>
        <p className="text-sm text-muted-foreground">
          Final recorded residual: 1 USDC stroop and 1 base unit of each stock. Mock holdings were
          donated, not purchased. Testnet resets can invalidate these links.
        </p>
        <a
          href={evidence.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="text-sm underline underline-offset-4"
        >
          Source report, deployment manifest & test runbook ↗
        </a>
      </CardContent>
    </Card>
  );
}

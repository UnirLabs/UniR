import { contractsConfig } from "@/config/contracts.config";

import { formatAddress } from "@/lib/format-address";

import { ExplorerLink } from "@/components/shared";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/ui";
import type { VaultConfig } from "@/features/vault/schemas/vault.schema";

export function ContractsCard({ config }: { config?: VaultConfig }) {
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>Contracts</CardTitle>
        <CardDescription>Deployed on Stellar.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <dl className="space-y-4">
          {[
            ["Vault / uIDX", contractsConfig.vault],
            ["Price oracle", contractsConfig.oracle],
            ["USDC SAC", contractsConfig.usdc]
          ].map(([label, id]) => (
            <div key={id} className="space-y-1">
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="font-mono text-xs break-all">
                <ExplorerLink
                  type="contract"
                  id={id}
                  network="TESTNET"
                  aria-label={label + " on Stellar Expert"}
                >
                  {id} ↗
                </ExplorerLink>
              </dd>
            </div>
          ))}
        </dl>
        {config && (
          <dl className="grid grid-cols-2 gap-4 border-t pt-4 text-sm">
            <div>
              <dt className="text-muted-foreground">Status</dt>
              <dd className="mt-1 font-medium">{config.paused ? "Paused" : "Active"}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Max price age</dt>
              <dd className="mt-1 font-medium">{config.max_price_age_secs.toString()} seconds</dd>
            </div>
            <div className="col-span-2">
              <dt className="text-muted-foreground">Admin</dt>
              <dd className="mt-1">
                <ExplorerLink
                  type="account"
                  id={config.admin}
                  network="TESTNET"
                  title={config.admin}
                >
                  {formatAddress(config.admin)} ↗
                </ExplorerLink>
              </dd>
            </div>
          </dl>
        )}
        <p className="text-xs text-muted-foreground">
          uIDX shares (SEP-41) are issued by the vault contract.
        </p>
      </CardContent>
    </Card>
  );
}

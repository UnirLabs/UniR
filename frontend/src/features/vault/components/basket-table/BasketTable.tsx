import { contractsConfig } from "@/config/contracts.config";

import { formatAddress } from "@/lib/format-address";

import { ExplorerLink } from "@/components/shared";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "@/ui";
import type { Constituent } from "@/features/vault/schemas/vault.schema";

export function BasketTable({ constituents }: { constituents: Constituent[] }) {
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>Basket configuration</CardTitle>
        <CardDescription>Target weight for each constituent.</CardDescription>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Asset</TableHead>
              <TableHead>Target weight</TableHead>
              <TableHead>Token</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {constituents.map((item) => (
              <TableRow key={item.token}>
                <TableCell className="font-semibold">
                  {contractsConfig.feeds.find((feed) => feed.token === item.token)?.code ??
                    "Unknown"}
                </TableCell>
                <TableCell>{item.weight_bps / 100}%</TableCell>
                <TableCell>
                  <ExplorerLink
                    type="contract"
                    id={item.token}
                    network="TESTNET"
                    title={item.token}
                  >
                    {formatAddress(item.token)} ↗
                  </ExplorerLink>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

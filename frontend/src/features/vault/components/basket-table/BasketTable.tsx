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
        <CardDescription>
          Live target weights, not actual portfolio allocations. No keeper or swaps in Week 1.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Mock asset</TableHead>
              <TableHead>Target</TableHead>
              <TableHead>Feed ID</TableHead>
              <TableHead>Decimals</TableHead>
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
                <TableCell>{item.feed_id}</TableCell>
                <TableCell>{item.decimals}</TableCell>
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

import { setTimeout as sleep } from 'node:timers/promises';
import { isDeepStrictEqual } from 'node:util';

import {
  Address,
  Networks,
  rpc,
  scValToNative,
  Transaction,
  TransactionBuilder,
} from '@stellar/stellar-sdk';

import type { KeeperDeployment } from '../../libs/soroban/keeper-deployment';
import { encodeLazerPayload, mockPrices } from './lazer-payload';
import {
  check,
  currentTimestampUs,
  PublicError,
  type TestnetEnv,
} from './testnet-env';
import type { TestnetRpc } from './testnet-rpc';
import { isSwapEvent } from './week2-smoke-safety';

/** Shared read/verification helpers for the live smokes. They never sign or submit. */
export const UNIT = 10_000_000n;
export const LEG_TIMEOUT_MS = 900_000;

export type Nav = {
  usdc_balance: bigint;
  total_value: bigint;
  total_supply: bigint;
  nav_per_share: bigint;
  holdings: { token: string; balance: bigint; value: bigint }[];
};
export type Snapshot = {
  supply: bigint;
  investorShares: bigint;
  investorUsdc: bigint;
  vaultUsdc: bigint;
  managerUsdc: bigint;
  stocks: { token: string; vault: bigint; manager: bigint; investor: bigint }[];
};
export type Fill = {
  intentId: string;
  hash: string;
  url: string;
  ledger: number;
  source: string;
  tokenIn: string;
  tokenOut: string;
  amountIn: string;
  amountOut: string;
};
export type SmokeReport = {
  assertions: string[];
  fills: Fill[];
  snapshots: Record<string, Snapshot>;
  nav: Record<string, Nav>;
};
export type Assert = {
  equal: (actual: unknown, expected: unknown, label: string) => void;
  truth: (condition: unknown, label: string) => void;
};

/** Every passed check is recorded by label; a failure stops the run with a public message. */
export function createAssertions(
  report: Pick<SmokeReport, 'assertions'>,
  prefix: string,
): Assert {
  return {
    equal: (actual, expected, label) => {
      check(
        isDeepStrictEqual(actual, expected),
        `${prefix} assertion failed: ${label}`,
      );
      report.assertions.push(label);
    },
    truth: (condition, label) => {
      check(condition, `${prefix} assertion failed: ${label}`);
      report.assertions.push(label);
    },
  };
}

export function createSmokeKit(options: {
  env: TestnetEnv;
  runner: TestnetRpc;
  manifest: KeeperDeployment;
  from: string;
  report: SmokeReport;
  save: () => void;
  assert: Assert;
  timeoutMs?: number;
}) {
  const { env, runner, manifest, from, report, save } = options;
  const { equal, truth } = options.assert;
  const { vault, mockSodax: manager, usdc } = manifest.contracts;
  const timeout = options.timeoutMs ?? LEG_TIMEOUT_MS;

  const prices = async () => {
    const ts = await currentTimestampUs(env.server);
    return encodeLazerPayload(ts, mockPrices(ts));
  };
  const balance = (token: string, address: string) =>
    runner.read<bigint>(
      token,
      'balance',
      token === vault ? { account: address } : { id: address },
    );
  const nav = async () =>
    runner.read<Nav>(vault, 'nav', { price_update: await prices() });
  const snapshot = async (): Promise<Snapshot> => ({
    supply: await runner.read<bigint>(vault, 'total_supply'),
    investorShares: await balance(vault, from),
    investorUsdc: await balance(usdc, from),
    vaultUsdc: await balance(usdc, vault),
    managerUsdc: await balance(usdc, manager),
    stocks: await Promise.all(
      manifest.feeds.map(async (f) => ({
        token: f.token,
        vault: await balance(f.token, vault),
        manager: await balance(f.token, manager),
        investor: await balance(f.token, from),
      })),
    ),
  });
  const capture = async (label: string) => {
    const n = await nav();
    const s = await snapshot();
    equal(n.total_supply, s.supply, `${label}: share supply agrees`);
    equal(n.usdc_balance, s.vaultUsdc, `${label}: cash agrees`);
    equal(
      n.total_value,
      s.vaultUsdc + s.stocks.reduce((sum, h) => sum + h.vault * 100n, 0n),
      `${label}: actual custody NAV`,
    );
    equal(
      n.nav_per_share,
      ((n.total_value + 1n) * UNIT) / (n.total_supply + 1n),
      `${label}: virtual-share NAV`,
    );
    report.snapshots[label] = s;
    report.nav[label] = n;
    save();
    return { n, s };
  };
  const scanFills = async (
    startLedger: number,
    beforeLedger?: number,
  ): Promise<Fill[]> => {
    // Every stage is bounded to minutes, but still page explicitly over both ledger and count limits.
    const tip = Math.min(
      (await env.server.getLatestLedger()).sequence,
      beforeLedger === undefined ? Number.MAX_SAFE_INTEGER : beforeLedger - 1,
    );
    let start = startLedger;
    let cursor: string | undefined;
    const fills: Fill[] = [];
    for (let page = 0; page < 100 && start <= tip; page++) {
      const end = Math.min(start + 10_000, tip + 1);
      const response = await env.server.getEvents({
        filters: [{ type: 'contract', contractIds: [vault] }],
        limit: 100,
        ...(cursor ? { cursor } : { startLedger: start, endLedger: end }),
      });
      for (const event of response.events) {
        if (!isSwapEvent(event)) continue;
        const id = Buffer.from(scValToNative(event.topic[1])).toString('hex');
        const old = report.fills.find((f) => f.intentId === id);
        if (old) {
          fills.push(old);
          continue;
        }
        const data = scValToNative(event.value);
        const record = await runner.read<any>(vault, 'swap_record', {
          intent_id: Buffer.from(id, 'hex'),
        });
        const receipt = await env.server.getTransaction(event.txHash);
        truth(
          receipt.status === rpc.Api.GetTransactionStatus.SUCCESS,
          `fill ${id}: confirmed SUCCESS`,
        );
        if (receipt.status !== rpc.Api.GetTransactionStatus.SUCCESS)
          throw new PublicError('Swap not confirmed.');
        const tx = TransactionBuilder.fromXDR(
          receipt.envelopeXdr,
          Networks.TESTNET,
        );
        check(tx instanceof Transaction, 'Unexpected fee-bump envelope.');
        truth(
          tx instanceof Transaction &&
            tx.source === manifest.keeper &&
            !receipt.feeBump,
          `fill ${id}: real keeper signer`,
        );
        truth(
          Buffer.from(tx.hash()).toString('hex') === event.txHash &&
            receipt.txHash === event.txHash,
          `fill ${id}: hash matches`,
        );
        const operation = tx.operations[0];
        check(
          operation.type === 'invokeHostFunction' &&
            operation.func.type === 'hostFunctionTypeInvokeContract',
          'Unexpected keeper operation.',
        );
        const call = operation.func.value;
        const args = call.args.map(scValToNative);
        equal(
          Address.fromScAddress(call.contractAddress).toString(),
          vault,
          `fill ${id}: vault target`,
        );
        equal(
          call.functionName.toString(),
          'execute_swap',
          `fill ${id}: swap method`,
        );
        equal(
          Buffer.from(args[0]).toString('hex'),
          id,
          `fill ${id}: intent identity`,
        );
        equal(args[1], data.token_in, `fill ${id}: signed input token`);
        equal(args[2], data.token_out, `fill ${id}: signed output token`);
        equal(args[3], data.amount_in, `fill ${id}: signed input amount`);
        equal(
          receipt.resultXdr.result.type,
          'txSuccess',
          `fill ${id}: successful result XDR`,
        );
        equal(
          receipt.ledger,
          event.ledger,
          `fill ${id}: transaction event ledger`,
        );
        equal(record.token_in, data.token_in, `fill ${id}: input receipt`);
        equal(record.token_out, data.token_out, `fill ${id}: output receipt`);
        equal(record.amount_in, data.amount_in, `fill ${id}: spent receipt`);
        equal(
          record.amount_out,
          data.amount_out,
          `fill ${id}: received receipt`,
        );
        equal(
          record.amount_out,
          scValToNative(receipt.returnValue!),
          `fill ${id}: return amount`,
        );
        truth(record.amount_out >= args[4], `fill ${id}: min-out respected`);
        equal(record.ledger, event.ledger, `fill ${id}: ledger receipt`);
        const fill: Fill = {
          intentId: id,
          hash: event.txHash,
          url: `https://stellar.expert/explorer/testnet/tx/${event.txHash}`,
          ledger: event.ledger,
          source: tx.source,
          tokenIn: data.token_in,
          tokenOut: data.token_out,
          amountIn: String(data.amount_in),
          amountOut: String(data.amount_out),
        };
        report.fills.push(fill);
        fills.push(fill);
        save();
        console.log(`Keeper fill: ${fill.url}`);
      }
      if (response.events.length === 100) {
        check(response.cursor !== cursor, 'Event cursor did not advance.');
        cursor = response.cursor;
        start = response.events[99].ledger;
      } else {
        start = Math.min(end, response.latestLedger + 1);
        cursor = undefined;
      }
    }
    return fills;
  };
  const awaitLegs = async (
    label: string,
    ledger: number,
    buy: boolean,
    beforeLedger?: number,
  ) => {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      const fills = (await scanFills(ledger, beforeLedger)).filter((f) =>
        buy ? f.tokenIn === usdc : f.tokenOut === usdc,
      );
      check(
        fills.length <= 4,
        `${label}: unexpected extra execution; stop and inspect.`,
      );
      if (fills.length === 4) {
        equal(
          new Set(fills.map((f) => (buy ? f.tokenOut : f.tokenIn))).size,
          4,
          `${label}: all four constituents`,
        );
        return fills;
      }
      await sleep(3000);
    }
    throw new PublicError(
      `${label}: timed out waiting for real keeper fills; journal retained, do not resubmit.`,
    );
  };
  const reserve = (n: Nav) => n.total_value / 10n;

  return {
    prices,
    balance,
    nav,
    snapshot,
    capture,
    scanFills,
    awaitLegs,
    reserve,
  };
}

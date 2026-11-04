import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { isDeepStrictEqual } from 'node:util';

import {
  Address,
  Asset,
  Keypair,
  Networks,
  Operation,
  rpc,
  scValToNative,
  StrKey,
  Transaction,
  TransactionBuilder,
  xdr,
} from '@stellar/stellar-sdk';

import { loadKeeperDeployment } from '../../libs/soroban/keeper-deployment';
import { encodeLazerPayload, mockPrices } from './lazer-payload';
import {
  assertTestnet,
  check,
  currentTimestampUs,
  loadTestnetEnv,
  PublicError,
  reportFailure,
} from './testnet-env';
import {
  Journal,
  MANIFEST_PATH,
  STATE_DIR,
  TestnetRpc,
  withScriptLock,
  writePublicJson,
} from './testnet-rpc';
import {
  assertSmokeResume,
  isAddressCredential,
  isSwapEvent,
} from './week2-smoke-safety';

const UNIT = 10_000_000n;
const TIMEOUT = 900_000;
type Nav = {
  usdc_balance: bigint;
  total_value: bigint;
  total_supply: bigint;
  nav_per_share: bigint;
  holdings: { token: string; balance: bigint; value: bigint }[];
};
type Snapshot = {
  supply: bigint;
  investorShares: bigint;
  investorUsdc: bigint;
  vaultUsdc: bigint;
  managerUsdc: bigint;
  stocks: { token: string; vault: bigint; manager: bigint; investor: bigint }[];
};
type Fill = {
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

/** This script submits ONLY investor actions. Every swap must come from the real Nest worker. */
export async function week2E2e(
  resumeEmpty = false,
  resumeConfirmed = false,
): Promise<void> {
  const env = loadTestnetEnv(true);
  const investor = env.investor!;
  const from = investor.publicKey();
  const manifest = loadKeeperDeployment(MANIFEST_PATH);
  await assertTestnet(env.server);
  check(
    manifest.issuer === env.admin.publicKey() &&
      manifest.contracts.usdc === env.usdc,
    'Deployment/environment accounts differ.',
  );
  const secret = process.env.UNIR_KEEPER_SECRET_KEY?.trim();
  check(
    secret && StrKey.isValidEd25519SecretSeed(secret),
    'Missing testnet keeper key.',
  );
  const keeper = Keypair.fromSecret(secret);
  check(
    keeper.publicKey() === manifest.keeper && keeper.publicKey() !== from,
    'Keeper must match manifest and differ from investor.',
  );
  const { vault, mockSodax: manager, usdc } = manifest.contracts;
  const journalPath = resolve(STATE_DIR, `e2e-week2-${vault}.json`);
  if (existsSync(journalPath)) {
    const previous = JSON.parse(readFileSync(journalPath, 'utf8'));
    assertSmokeResume(
      previous,
      resumeEmpty ? 'empty' : resumeConfirmed ? 'confirmed' : 'new',
    );
  } else
    check(!resumeEmpty && !resumeConfirmed, 'No journal exists to resume.');
  const journal = new Journal(
    journalPath,
    JSON.stringify({
      network: Networks.TESTNET,
      vault,
      from,
      keeper: manifest.keeper,
    }),
  );
  const runner = new TestnetRpc(env, journal);
  const reportPath = resolve(STATE_DIR, `e2e-week2-${vault}.report.json`);
  const report = {
    version: 2,
    network: 'TESTNET',
    mockOracle: true,
    mockSodax: true,
    mockPriceUsd: 100,
    vault,
    manager,
    investor: from,
    keeper: manifest.keeper,
    startedAt: new Date().toISOString(),
    completedAt: null as string | null,
    status: 'RUNNING',
    failureLocation: null as string | null,
    assertions: [] as string[],
    transactions: journal.state.transactions,
    fills: [] as Fill[],
    snapshots: {} as Record<string, Snapshot>,
    nav: {} as Record<string, Nav>,
    negatives: [] as {
      name: string;
      expected: string | number;
      actual: string | number;
      unchanged: boolean;
    }[],
  };
  if (resumeConfirmed) {
    const restored: typeof report = JSON.parse(
      readFileSync(reportPath, 'utf8'),
    );
    check(
      restored.vault === vault &&
        restored.investor === from &&
        restored.keeper === manifest.keeper &&
        restored.status === 'STOPPED',
      'Resume report identity/status mismatch.',
    );
    writePublicJson(reportPath + '.before-resume-' + Date.now(), restored);
    for (const s of Object.values(restored.snapshots)) {
      for (const key of [
        'supply',
        'investorShares',
        'investorUsdc',
        'vaultUsdc',
        'managerUsdc',
      ] as const)
        s[key] = BigInt(s[key]);
      for (const h of s.stocks)
        for (const key of ['vault', 'manager', 'investor'] as const)
          h[key] = BigInt(h[key]);
    }
    for (const n of Object.values(restored.nav)) {
      for (const key of [
        'usdc_balance',
        'total_value',
        'total_supply',
        'nav_per_share',
      ] as const)
        n[key] = BigInt(n[key]);
      for (const h of n.holdings) {
        h.balance = BigInt(h.balance);
        h.value = BigInt(h.value);
      }
    }
    // Confirm each existing hash on chain before allowing ANY further investor action.
    for (const [label, receipt] of Object.entries(journal.state.transactions)) {
      const live = await env.server.getTransaction(receipt.hash);
      check(
        live.status === rpc.Api.GetTransactionStatus.SUCCESS,
        'Resume requires confirmed SUCCESS for every previous hash.',
      );
      const tx = TransactionBuilder.fromXDR(live.envelopeXdr, Networks.TESTNET);
      check(
        tx instanceof Transaction &&
          tx.source === from &&
          Buffer.from(tx.hash()).toString('hex') === receipt.hash &&
          live.ledger === receipt.ledger,
        'Resume transaction identity mismatch.',
      );
      if (label.startsWith('deposit-')) {
        const op = tx.operations[0];
        check(
          tx.operations.length === 1 &&
            op.type === 'invokeHostFunction' &&
            op.func.type === 'hostFunctionTypeInvokeContract',
          'Invalid resumed deposit.',
        );
        const call = op.func.value;
        const args = call.args.map(scValToNative);
        check(
          Address.fromScAddress(call.contractAddress).toString() === vault &&
            call.functionName.toString() === 'deposit' &&
            args[0] === from &&
            args[1] === UNIT,
          'Resumed deposit arguments mismatch.',
        );
        check(
          receipt.returnValueXdr === live.returnValue?.toXDR('base64'),
          'Resumed deposit return mismatch.',
        );
        check(
          restored.snapshots['before-' + label] &&
            restored.nav['before-' + label],
          'Missing original pre-deposit snapshot.',
        );
      }
    }
    Object.assign(report, restored, {
      status: 'RUNNING',
      failureLocation: null,
      transactions: journal.state.transactions,
    });
  }
  const save = () => writePublicJson(reportPath, report);
  const equal = (actual: unknown, expected: unknown, label: string) => {
    check(
      isDeepStrictEqual(actual, expected),
      `Week-2 assertion failed: ${label}`,
    );
    report.assertions.push(label);
  };
  const truth = (condition: unknown, label: string) => {
    check(condition, `Week-2 assertion failed: ${label}`);
    report.assertions.push(label);
  };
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
    const deadline = Date.now() + TIMEOUT;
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
  const expectReject = async (
    name: string,
    expected: number | 'AUTH',
    args: object,
    source = manifest.keeper,
  ) => {
    if (
      resumeConfirmed &&
      report.negatives.some(
        (n) =>
          n.name === name &&
          n.expected === expected &&
          n.actual === expected &&
          n.unchanged,
      )
    )
      return;
    const before = await snapshot();
    const op = await runner.operation(vault, 'execute_swap', {
      ...args,
      price_update: await prices(),
    });
    const tx = new TransactionBuilder(await env.server.getAccount(source), {
      fee: '100',
      networkPassphrase: Networks.TESTNET,
    })
      .addOperation(op)
      .setTimeout(120)
      .build();
    const result = await env.server.simulateTransaction(tx);
    truth(rpc.Api.isSimulationError(result), `${name}: rejected simulation`);
    if (!rpc.Api.isSimulationError(result))
      throw new PublicError('Expected rejected simulation.');
    let actual: string | number;
    if (expected === 'AUTH') {
      // Simulation may return an unsigned address-credential auth instead of enforcing it;
      // a wrong-source envelope is tested offline using actual Soroban authorization tests.
      truth(
        /^HostError: Error\(Auth,/.test(result.error.trim()),
        `${name}: exact Auth error`,
      );
      actual = 'AUTH';
    } else {
      const match = /^HostError: Error\(Contract, #(\d+)\)/.exec(
        result.error.trim(),
      );
      actual = match ? Number(match[1]) : 'UNCLASSIFIED';
      equal(actual, expected, `${name}: exact root code`);
    }
    equal(await snapshot(), before, `${name}: unchanged custody and shares`);
    report.negatives.push({ name, expected, actual, unchanged: true });
    save();
  };
  try {
    for (const [id, hash] of [
      [vault, manifest.wasmHashes.indexVault],
      [manager, manifest.wasmHashes.mockSodax],
      [manifest.contracts.oracle, manifest.wasmHashes.mockPythLazer],
    ]) {
      const instance = await env.server.getContractInstance(id);
      truth(
        instance.executable.type === 'contractExecutableWasm' &&
          Buffer.from(instance.executable.wasmHash.value).toString('hex') ===
            hash,
        `WASM verified: ${id}`,
      );
    }
    equal(
      await runner.read(vault, 'execution_config'),
      {
        asset_manager: manager,
        keeper: manifest.keeper,
        max_slippage_bps: 100,
        reserve_bps: 1000,
      },
      'Approved execution config',
    );
    // Only missing trustlines are created; no replacement accounts or USDC issuance.
    const missing = [];
    for (const feed of manifest.feeds) {
      const asset = new Asset(feed.code, manifest.issuer);
      const key = xdr.LedgerKey.trustline(
        new xdr.LedgerKeyTrustLine({
          accountId: investor.xdrAccountId(),
          asset: asset.toTrustLineXdrObject(),
        }),
      );
      if (!(await env.server.getLedgerEntries(key)).entries.length)
        missing.push(Operation.changeTrust({ asset }));
    }
    if (missing.length)
      await runner.send('stock-trustlines', investor, missing, false);
    const initial = resumeConfirmed
      ? { s: report.snapshots.initial, n: report.nav.initial }
      : await capture('initial');
    check(initial.s && initial.n, 'Missing original initial snapshot.');
    equal(
      initial.s.supply,
      0n,
      'No existing investor shares (week-1 dust allowed)',
    );
    truth(
      initial.s.investorUsdc >= 4n * UNIT,
      'Investor funded for four 1-USDC deposits',
    );
    for (let i = 1; i <= 4; i++) {
      const priorDeposit = journal.state.transactions[`deposit-${i}`];
      const before = priorDeposit
        ? {
            s: report.snapshots[`before-deposit-${i}`],
            n: report.nav[`before-deposit-${i}`],
          }
        : await capture(`before-deposit-${i}`);
      const expected =
        (UNIT * (before.n.total_supply + 1n)) / (before.n.total_value + 1n);
      const minted = priorDeposit
        ? (scValToNative(
            xdr.ScVal.fromXDR(priorDeposit.returnValueXdr!, 'base64'),
          ) as bigint)
        : await runner.invoke<bigint>(
            `deposit-${i}`,
            investor,
            vault,
            'deposit',
            {
              from,
              usdc_amount: UNIT,
              min_shares: expected,
              price_update: await prices(),
            },
          );
      equal(minted, expected, `deposit ${i}: immediate NAV-based mint`);
      const ledger = journal.state.transactions[`deposit-${i}`].ledger!;
      const fills = await awaitLegs(
        `deposit ${i}`,
        ledger,
        true,
        journal.state.transactions[`deposit-${i + 1}`]?.ledger,
      );
      const after = report.snapshots[`after-buys-${i}`]
        ? {
            s: report.snapshots[`after-buys-${i}`],
            n: report.nav[`after-buys-${i}`],
          }
        : await capture(`after-buys-${i}`);
      equal(
        after.s.investorShares - before.s.investorShares,
        minted,
        `deposit ${i}: no share changes from keeper`,
      );
      equal(
        before.s.investorUsdc - after.s.investorUsdc,
        UNIT,
        `deposit ${i}: investor USDC debit`,
      );
      const spent = fills.reduce((sum, f) => sum + BigInt(f.amountIn), 0n);
      equal(
        after.s.managerUsdc - before.s.managerUsdc,
        spent,
        `deposit ${i}: USDC arrives at AM inventory`,
      );
      equal(
        before.s.vaultUsdc + UNIT - after.s.vaultUsdc,
        spent,
        `deposit ${i}: vault swap debit`,
      );
      for (const fill of fills) {
        const a = before.s.stocks.find((h) => h.token === fill.tokenOut)!;
        const b = after.s.stocks.find((h) => h.token === fill.tokenOut)!;
        equal(
          b.vault - a.vault,
          BigInt(fill.amountOut),
          `deposit ${i}: custody purchased ${fill.tokenOut}`,
        );
        equal(
          a.manager - b.manager,
          BigInt(fill.amountOut),
          `deposit ${i}: stock comes from inventory`,
        );
      }
      truth(
        after.n.usdc_balance >= reserve(after.n),
        `deposit ${i}: reserve preserved`,
      );
      truth(
        after.n.usdc_balance <= reserve(after.n) + 10_000n,
        `deposit ${i}: cash approximately 10% NAV`,
      );
      const loss = before.n.total_value + UNIT - after.n.total_value;
      truth(
        loss >= 0n && loss <= 400n,
        `deposit ${i}: only stock-unit rounding loss at zero fee`,
      );
    }
    equal(
      report.fills.filter((f) => f.tokenIn === usdc).length,
      16,
      'At least 16 real keeper buy transactions',
    );
    const first = report.fills[0];
    const baseArgs = {
      intent_id: Buffer.alloc(32, 239),
      token_in: usdc,
      token_out: manifest.feeds[0].token,
      amount_in: UNIT,
      min_amount_out: 1n,
      price_update: await prices(),
    };
    await expectReject('replay', 16, {
      ...baseArgs,
      intent_id: Buffer.from(first.intentId, 'hex'),
    });
    await expectReject('reserve breach', 18, baseArgs);
    await expectReject('non-constituent', 17, {
      ...baseArgs,
      token_out: manager,
    });
    // A valid stock->USDC quote with impossible min-out must fail before any debit.
    await expectReject('slippage', 11, {
      ...baseArgs,
      token_in: manifest.feeds[0].token,
      token_out: usdc,
      amount_in: 1000n,
      min_amount_out: UNIT,
    });
    // Soroban simulation records non-source auth, rather than cryptographically verifying it.
    // Prove a wrong-source transaction cannot use this script's source-only signing boundary.
    const beforeUnauthorized = await snapshot();
    const unauthorized = await env.server.simulateTransaction(
      new TransactionBuilder(await env.server.getAccount(from), {
        fee: '100',
        networkPassphrase: Networks.TESTNET,
      })
        .addOperation(
          await runner.operation(vault, 'execute_swap', {
            ...baseArgs,
            token_in: manifest.feeds[0].token,
            token_out: usdc,
            amount_in: 1000n,
            price_update: await prices(),
          }),
        )
        .setTimeout(120)
        .build(),
    );
    truth(
      rpc.Api.isSimulationSuccess(unauthorized) &&
        unauthorized.result?.auth.some((a) =>
          isAddressCredential(a.credentials.type),
        ),
      'Non-keeper source requires unavailable keeper authorization; never signed/submitted',
    );
    equal(
      await snapshot(),
      beforeUnauthorized,
      'Non-keeper simulation changes no balances/supply',
    );
    report.negatives.push({
      name: 'non-keeper source',
      expected: 'ADDRESS_AUTH_REQUIRED',
      actual: 'ADDRESS_AUTH_REQUIRED',
      unchanged: true,
    });
    // Drain 90% of idle cash. The worker, not this script, must subsequently SELL.
    const beforeRedeem = await capture('before-redeem');
    const shares =
      (((beforeRedeem.n.usdc_balance * 9n) / 10n) *
        (beforeRedeem.n.total_supply + 1n)) /
      (beforeRedeem.n.total_value + 1n);
    truth(shares > 0n, 'Meaningful first USDC redeem');
    const expectedPayout =
      (shares * (beforeRedeem.n.total_value + 1n)) /
      (beforeRedeem.n.total_supply + 1n);
    equal(
      await runner.invoke<bigint>(
        'redeem-drain-reserve',
        investor,
        vault,
        'redeem',
        {
          from,
          shares,
          min_usdc: expectedPayout,
          price_update: await prices(),
        },
      ),
      expectedPayout,
      'First USDC redemption exact payout',
    );
    await awaitLegs(
      'reserve refill',
      journal.state.transactions['redeem-drain-reserve'].ledger!,
      false,
    );
    const replenished = await capture('after-sells');
    truth(
      replenished.n.usdc_balance >= reserve(replenished.n),
      'Sell legs restore USDC reserve',
    );
    equal(
      replenished.s.investorUsdc - beforeRedeem.s.investorUsdc,
      expectedPayout,
      'Investor receives first USDC redeem',
    );
    const secondShares =
      ((replenished.n.usdc_balance / 5n) * (replenished.n.total_supply + 1n)) /
      (replenished.n.total_value + 1n);
    const secondPayout =
      (secondShares * (replenished.n.total_value + 1n)) /
      (replenished.n.total_supply + 1n);
    equal(
      await runner.invoke<bigint>(
        'redeem-after-refill',
        investor,
        vault,
        'redeem',
        {
          from,
          shares: secondShares,
          min_usdc: secondPayout,
          price_update: await prices(),
        },
      ),
      secondPayout,
      'Replenished cash supports second USDC redemption',
    );
    const beforeExit = await capture('before-in-kind');
    const remaining = beforeExit.s.investorShares;
    const payouts = await runner.invoke<[string, bigint][]>(
      'redeem-in-kind',
      investor,
      vault,
      'redeem_in_kind',
      { from, shares: remaining },
    );
    const expectedKind = [
      [
        usdc,
        ((beforeExit.s.vaultUsdc + 1n) * remaining) /
          (beforeExit.s.supply + 1n),
      ],
      ...beforeExit.s.stocks.map((h) => [
        h.token,
        (h.vault * remaining) / (beforeExit.s.supply + 1n),
      ]),
    ];
    equal(payouts, expectedKind, 'In-kind payout preserves virtual share');
    const final = await capture('final');
    equal(final.s.supply, 0n, 'All real shares redeemed');
    equal(final.s.investorShares, 0n, 'Investor shares zero');
    truth(
      final.s.vaultUsdc >= 0n && final.s.stocks.every((h) => h.vault >= 0n),
      'Residual dust never swept',
    );
    report.assertions = [...new Set(report.assertions)];
    report.negatives = [
      ...new Map(report.negatives.map((n) => [n.name, n])).values(),
    ];
    report.status = 'SUCCESS';
    report.completedAt = new Date().toISOString();
    journal.complete();
    save();
    writePublicJson(resolve(STATE_DIR, 'week2-latest-report.json'), report);
    console.log(`Week-2 smoke SUCCESS: ${reportPath}`);
  } catch (error) {
    report.status = 'STOPPED';
    // Code locations only, never an SDK error message/URL/stack or secret values.
    report.failureLocation =
      error instanceof Error
        ? (error.stack?.match(/\/src\/[A-Za-z0-9/._-]+:\d+:\d+/)?.[0] ?? null)
        : null;
    save();
    throw error;
  }
}

export async function main(args = process.argv.slice(2)): Promise<void> {
  if (args.length === 1 && args[0] === '--help') {
    console.log(
      'contracts:e2e:week2:testnet\nTESTNET MOCK ONLY. Run the real Nest keeper separately. Single-use; never auto-replays interrupted investor actions.',
    );
    return;
  }
  check(
    args.length === 0 ||
      (args.length === 1 &&
        ['--resume-empty', '--resume-confirmed'].includes(args[0])),
    'Usage: contracts:e2e:week2:testnet [--help | --resume-empty | --resume-confirmed]',
  );
  await withScriptLock(() =>
    week2E2e(
      args.includes('--resume-empty'),
      args.includes('--resume-confirmed'),
    ),
  );
}
if (require.main === module) void main().catch(reportFailure);

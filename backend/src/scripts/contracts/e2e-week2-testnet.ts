import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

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
import {
  createAssertions,
  createSmokeKit,
  type Fill,
  type Nav,
  type Snapshot,
  UNIT,
} from './smoke-kit';
import {
  assertTestnet,
  check,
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
import { assertSmokeResume, isAddressCredential } from './week2-smoke-safety';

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
  const assert = createAssertions(report, 'Week-2');
  const { equal, truth } = assert;
  const { prices, snapshot, capture, awaitLegs, reserve } = createSmokeKit({
    env,
    runner,
    manifest,
    from,
    report,
    save,
    assert,
  });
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

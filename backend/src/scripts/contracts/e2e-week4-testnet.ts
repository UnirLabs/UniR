import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

import {
  Address,
  Asset,
  Networks,
  rpc,
  scValToNative,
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
  VaultSimulationError,
} from './testnet-env';
import {
  Journal,
  MANIFEST_PATH,
  type Receipt,
  STATE_DIR,
  TestnetRpc,
  withScriptLock,
  writePublicJson,
} from './testnet-rpc';

const DEPOSIT = 2n * UNIT;
const API_TIMEOUT_MS = 20_000;
const API_SETTLE_MS = 180_000;
/** Statuses that mean the Keeper still owns, or needs an operator for, a transaction. */
const BLOCKING = ['PLANNED', 'SUBMITTED', 'FAILED', 'EXPIRED'] as const;

type ApiIntent = {
  intentId: string;
  sideLabel: string;
  statusLabel: string;
  txHash: string | null;
  tokenIn: string;
  tokenOut: string;
  amountIn: string;
  amountOut: string | null;
};
type ApiStatus = {
  enabled: boolean;
  ready: boolean;
  deployment?: { vault?: string } | null;
  counts?: { label: string; count: number }[] | null;
};

/** Read-only Keeper API base URL: local HTTP or HTTPS, without credentials/query. */
export function smokeApiUrl(value: string | undefined): string {
  check(
    value?.trim(),
    'Missing UNIR_SMOKE_API_URL (Keeper read API, e.g. http://localhost:3002).',
  );
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new PublicError('Invalid UNIR_SMOKE_API_URL.');
  }
  check(
    !url.username && !url.password && !url.search && !url.hash,
    'UNIR_SMOKE_API_URL must not contain credentials, query or fragment.',
  );
  check(
    url.protocol === 'https:' ||
      (url.protocol === 'http:' &&
        ['localhost', '127.0.0.1'].includes(url.hostname)),
    'UNIR_SMOKE_API_URL must be HTTPS or http://localhost.',
  );
  return url.origin + url.pathname.replace(/\/+$/, '');
}

/** The smoke starts only against an enabled read model with no unresolved Keeper work. */
export function assertKeeperIdle(status: ApiStatus, vault: string): void {
  check(
    status.enabled === true && status.ready === true,
    'Keeper API is not enabled/ready.',
  );
  check(
    status.deployment?.vault === vault,
    'Keeper API reports a different vault.',
  );
  check(Array.isArray(status.counts), 'Keeper API counts unavailable.');
  for (const label of BLOCKING) {
    const row = status.counts.find((c) => c.label === label);
    check(
      row && row.count === 0,
      `Keeper has ${label} intents; reconcile before the smoke.`,
    );
  }
}

const RESUMABLE = ['deposit', 'redeem-drain-reserve'] as const;
export type Week4ResumeMode = 'new' | 'empty' | 'confirmed';

/**
 * Operator-requested resume gate, never an automatic retry. `confirmed` accepts only a
 * STOPPED run whose every recorded investor transaction is SUCCESS and precedes the
 * in-kind exit; recorded labels are reconciled, never rebuilt or resent.
 */
export function assertWeek4Resume(
  previous: unknown,
  mode: Week4ResumeMode,
  report?: unknown,
): void {
  const journal = previous as {
    complete?: boolean;
    transactions?: Record<string, { status?: string }>;
  };
  check(
    journal &&
      journal.complete === false &&
      journal.transactions &&
      typeof journal.transactions === 'object',
    'Only an incomplete, valid smoke journal can be resumed.',
  );
  const labels = Object.keys(journal.transactions);
  if (mode === 'empty') {
    check(labels.length === 0, 'Resume-empty requires zero transactions.');
    return;
  }
  check(
    mode === 'confirmed' &&
      labels.length > 0 &&
      labels.every(
        (label) =>
          (RESUMABLE as readonly string[]).includes(label) &&
          journal.transactions![label].status === 'SUCCESS',
      ) &&
      (!labels.includes('redeem-drain-reserve') || labels.includes('deposit')),
    'Resume requires exclusively confirmed deposit/redeem receipts. No unresolved or in-kind replay.',
  );
  const r = report as { status?: string } | undefined;
  check(r?.status === 'STOPPED', 'Resume requires a STOPPED report.');
}

/** Reports store bigint values as decimal strings. */
function restoreBigints(report: any): void {
  for (const s of Object.values<any>(report.snapshots ?? {})) {
    for (const key of [
      'supply',
      'investorShares',
      'investorUsdc',
      'vaultUsdc',
      'managerUsdc',
    ])
      s[key] = BigInt(s[key]);
    for (const h of s.stocks)
      for (const key of ['vault', 'manager', 'investor'])
        h[key] = BigInt(h[key]);
  }
  for (const n of Object.values<any>(report.nav ?? {})) {
    for (const key of [
      'usdc_balance',
      'total_value',
      'total_supply',
      'nav_per_share',
    ])
      n[key] = BigInt(n[key]);
    for (const h of n.holdings) {
      h.balance = BigInt(h.balance);
      h.value = BigInt(h.value);
    }
  }
  for (const key of [
    'depositUsdc',
    'initialInvestorShares',
    'minted',
    'drainShares',
    'inKindShares',
  ])
    if (report[key] !== null && report[key] !== undefined)
      report[key] = BigInt(report[key]);
}

/** Week-4 final acceptance smoke. Submits ONLY investor actions; every swap must come from the real Nest worker. */
export async function week4E2e(mode: Week4ResumeMode = 'new'): Promise<void> {
  const api = smokeApiUrl(process.env.UNIR_SMOKE_API_URL);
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
  // Only the public Keeper address is needed: this script never loads or uses the Keeper seed.
  check(
    from !== manifest.keeper && from !== manifest.issuer,
    'Investor must differ from the Keeper and the issuer/admin.',
  );
  const { vault, mockSodax: manager, usdc } = manifest.contracts;
  const journalPath = resolve(STATE_DIR, `e2e-week4-${vault}.json`);
  const reportPath = resolve(STATE_DIR, `e2e-week4-${vault}.report.json`);
  if (existsSync(journalPath))
    assertWeek4Resume(
      JSON.parse(readFileSync(journalPath, 'utf8')),
      mode,
      mode === 'confirmed' && existsSync(reportPath)
        ? JSON.parse(readFileSync(reportPath, 'utf8'))
        : undefined,
    );
  else check(mode === 'new', 'No journal exists to resume.');
  const journal = new Journal(
    journalPath,
    JSON.stringify({
      smoke: 'week4',
      network: Networks.TESTNET,
      vault,
      from,
      keeper: manifest.keeper,
    }),
  );
  const runner = new TestnetRpc(env, journal);
  const report = {
    version: 1,
    smoke: 'week4-final',
    network: 'TESTNET',
    mockOracle: true,
    mockSodax: true,
    mockPriceUsd: 100,
    vault,
    manager,
    oracle: manifest.contracts.oracle,
    usdc,
    investor: from,
    keeper: manifest.keeper,
    startedAt: new Date().toISOString(),
    completedAt: null as string | null,
    status: 'RUNNING',
    failureLocation: null as string | null,
    depositUsdc: DEPOSIT,
    initialInvestorShares: null as bigint | null,
    minted: null as bigint | null,
    drainShares: null as bigint | null,
    inKindShares: null as bigint | null,
    assertions: [] as string[],
    transactions: journal.state.transactions,
    fills: [] as Fill[],
    snapshots: {} as Record<string, Snapshot>,
    nav: {} as Record<string, Nav>,
    negatives: [] as {
      name: string;
      expected: number;
      actual: number | string;
      unchanged: boolean;
    }[],
    api: {
      statusBefore: null as ApiStatus | null,
      statusAfter: null as ApiStatus | null,
      legs: {} as Record<string, ApiIntent[]>,
      attribution: {} as Record<
        string,
        { triggerTx: string; triggerTxLegs: number; triggerEvents: string[] }
      >,
    },
    resumes: [] as { at: string; reconciled: string[] }[],
  };
  if (mode === 'confirmed') {
    const restored = JSON.parse(readFileSync(reportPath, 'utf8'));
    check(
      restored.smoke === 'week4-final' &&
        restored.vault === vault &&
        restored.investor === from &&
        restored.keeper === manifest.keeper,
      'Resume report identity mismatch.',
    );
    writePublicJson(`${reportPath}.before-resume-${Date.now()}`, restored);
    restoreBigints(restored);
    // Confirm each recorded hash on chain before allowing ANY further investor action.
    for (const [label, receipt] of Object.entries<Receipt>(
      journal.state.transactions,
    )) {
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
          live.ledger === receipt.ledger &&
          receipt.returnValueXdr === live.returnValue?.toXDR('base64'),
        'Resume transaction identity mismatch.',
      );
      const op = tx.operations[0];
      check(
        tx.operations.length === 1 &&
          op.type === 'invokeHostFunction' &&
          op.func.type === 'hostFunctionTypeInvokeContract',
        'Invalid resumed transaction.',
      );
      const call = op.func.value;
      const args = call.args.map(scValToNative);
      const [method, amount] =
        label === 'deposit'
          ? ['deposit', DEPOSIT]
          : ['redeem', restored.drainShares as bigint];
      check(
        Address.fromScAddress(call.contractAddress).toString() === vault &&
          call.functionName.toString() === method &&
          args[0] === from &&
          args[1] === amount,
        'Resumed transaction arguments mismatch.',
      );
    }
    check(
      restored.snapshots.initial &&
        restored.nav.initial &&
        restored.minted !== null &&
        (!journal.state.transactions['redeem-drain-reserve'] ||
          (restored.snapshots['before-redeem'] &&
            restored.drainShares !== null)),
      'Missing original pre-transaction snapshots.',
    );
    Object.assign(report, restored, {
      status: 'RUNNING',
      failureLocation: null,
      completedAt: null,
      transactions: journal.state.transactions,
      api: { ...report.api, ...restored.api },
      resumes: [
        ...(restored.resumes ?? []),
        {
          at: new Date().toISOString(),
          reconciled: Object.keys(journal.state.transactions),
        },
      ],
    });
  }
  const save = () => writePublicJson(reportPath, report);
  const assert = createAssertions(report, 'Week-4');
  const { equal, truth } = assert;
  const kit = createSmokeKit({
    env,
    runner,
    manifest,
    from,
    report,
    save,
    assert,
  });
  const { prices, snapshot, awaitLegs, reserve } = kit;
  /** A resumed run reuses the ORIGINAL snapshot of a completed stage; later stages are fresh. */
  const capture = async (label: string) =>
    report.snapshots[label] && report.nav[label]
      ? { s: report.snapshots[label], n: report.nav[label] }
      : kit.capture(label);
  const apiGet = async <T>(path: string): Promise<T> => {
    let response: Response;
    try {
      response = await fetch(api + path, {
        signal: AbortSignal.timeout(API_TIMEOUT_MS),
      });
    } catch {
      throw new PublicError('Keeper API unavailable.');
    }
    check(response.ok, `Keeper API returned HTTP ${response.status}.`);
    return (await response.json()) as T;
  };
  const status = () => apiGet<ApiStatus>('/v1/keeper/status');
  const publicStatus = (s: ApiStatus): ApiStatus => ({
    enabled: s.enabled,
    ready: s.ready,
    deployment: { vault: s.deployment?.vault },
    counts: s.counts,
  });
  /**
   * The read model must show every on-chain fill as the same CONFIRMED intent. Legs are
   * looked up by intent ID: a reserve check may own legs caused by an investor event whose
   * ingestion it raced, so the trigger attribution is recorded rather than assumed.
   */
  const awaitApiLegs = async (
    label: string,
    triggerTx: string,
    side: 'BUY' | 'SELL',
    fills: Fill[],
  ) => {
    const deadline = Date.now() + API_SETTLE_MS;
    let rows: (ApiIntent & { triggerEvent: string })[] = [];
    while (Date.now() < deadline) {
      rows = await Promise.all(
        fills.map((f) =>
          apiGet<ApiIntent & { triggerEvent: string }>(
            `/v1/keeper/intents/${f.intentId}`,
          ),
        ),
      );
      if (rows.every((r) => r.statusLabel === 'CONFIRMED')) break;
      await sleep(3000);
    }
    truth(
      rows.every((r) => r.statusLabel === 'CONFIRMED' && r.sideLabel === side),
      `${label}: API legs CONFIRMED ${side}`,
    );
    for (const [index, row] of rows.entries()) {
      const fill = fills[index];
      equal(
        [
          row.intentId,
          row.txHash,
          row.tokenIn,
          row.tokenOut,
          row.amountIn,
          row.amountOut,
        ],
        [
          fill.intentId,
          fill.hash,
          fill.tokenIn,
          fill.tokenOut,
          fill.amountIn,
          fill.amountOut,
        ],
        `${label}: API record matches on-chain fill ${fill.intentId}`,
      );
    }
    const byTrigger = await apiGet<{ data: ApiIntent[] }>(
      `/v1/keeper/intents?triggerTx=${triggerTx}&limit=100`,
    );
    report.api.attribution[label] = {
      triggerTx,
      triggerTxLegs: byTrigger.data.length,
      triggerEvents: [...new Set(rows.map((r) => r.triggerEvent))],
    };
    report.api.legs[label] = rows.map((r) => ({
      intentId: r.intentId,
      sideLabel: r.sideLabel,
      statusLabel: r.statusLabel,
      txHash: r.txHash,
      tokenIn: r.tokenIn,
      tokenOut: r.tokenOut,
      amountIn: r.amountIn,
      amountOut: r.amountOut,
    }));
    save();
  };
  /** Simulation only: never signed or submitted. */
  const expectReject = async (
    name: string,
    expected: number,
    method: string,
    args: () => Promise<object>,
  ) => {
    // A resumed run keeps the original result: current state no longer matches that stage.
    if (
      report.negatives.some(
        (n) => n.name === name && n.actual === expected && n.unchanged,
      )
    )
      return;
    const before = await snapshot();
    let actual: number | string = 'ACCEPTED';
    try {
      await runner.read(vault, method, await args(), from);
    } catch (error) {
      if (!(error instanceof VaultSimulationError)) throw error;
      actual = error.code;
    }
    equal(actual, expected, `${name}: exact root code`);
    equal(await snapshot(), before, `${name}: unchanged custody and shares`);
    report.negatives.push({ name, expected, actual, unchanged: true });
    save();
  };
  try {
    // ---- Preflight: nothing is signed before every check passes.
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
    for (const feed of manifest.feeds) {
      const asset = new Asset(feed.code, manifest.issuer);
      const key = xdr.LedgerKey.trustline(
        new xdr.LedgerKeyTrustLine({
          accountId: investor.xdrAccountId(),
          asset: asset.toTrustLineXdrObject(),
        }),
      );
      truth(
        (await env.server.getLedgerEntries(key)).entries.length === 1,
        `Investor trustline present: ${feed.code}`,
      );
    }
    const before = await status();
    assertKeeperIdle(before, vault);
    report.api.statusBefore = publicStatus(before);
    report.assertions.push('Keeper API enabled, ready and idle');

    // ---- 1. Initial state: an existing (week-3) position is allowed and must be preserved.
    const initial = await capture('initial');
    report.initialInvestorShares = initial.s.investorShares;
    save();
    truth(
      initial.s.investorUsdc >= DEPOSIT,
      'Investor funded for a 2-USDC deposit',
    );

    // ---- 2. Deposit: instant NAV-priced mint, exact return value.
    const expected =
      (DEPOSIT * (initial.n.total_supply + 1n)) / (initial.n.total_value + 1n);
    truth(expected > 0n, 'Deposit quote is positive');
    const minted = await runner.invoke<bigint>(
      'deposit',
      investor,
      vault,
      'deposit',
      {
        from,
        usdc_amount: DEPOSIT,
        min_shares: expected,
        price_update: await prices(),
      },
    );
    equal(minted, expected, 'Deposit: immediate NAV-based mint');
    report.minted = minted;
    save();
    const deposit = journal.state.transactions.deposit;

    // ---- 3. Four real Keeper BUY legs.
    const buys = await awaitLegs('deposit', deposit.ledger!, true);
    const afterBuys = await capture('after-buys');
    equal(
      afterBuys.s.investorShares - initial.s.investorShares,
      minted,
      'Deposit: no share changes from keeper',
    );
    equal(
      initial.s.investorUsdc - afterBuys.s.investorUsdc,
      DEPOSIT,
      'Deposit: investor USDC debit',
    );
    equal(
      afterBuys.s.supply - initial.s.supply,
      minted,
      'Deposit: supply grows by minted shares only',
    );
    const spent = buys.reduce((sum, f) => sum + BigInt(f.amountIn), 0n);
    equal(
      afterBuys.s.managerUsdc - initial.s.managerUsdc,
      spent,
      'Deposit: USDC arrives at AM inventory',
    );
    equal(
      initial.s.vaultUsdc + DEPOSIT - afterBuys.s.vaultUsdc,
      spent,
      'Deposit: vault swap debit',
    );
    for (const fill of buys) {
      const a = initial.s.stocks.find((h) => h.token === fill.tokenOut)!;
      const b = afterBuys.s.stocks.find((h) => h.token === fill.tokenOut)!;
      equal(
        b.vault - a.vault,
        BigInt(fill.amountOut),
        `Deposit: custody purchased ${fill.tokenOut}`,
      );
      equal(
        a.manager - b.manager,
        BigInt(fill.amountOut),
        `Deposit: stock comes from inventory ${fill.tokenOut}`,
      );
    }
    truth(
      afterBuys.n.usdc_balance >= reserve(afterBuys.n),
      'Deposit: reserve preserved',
    );
    truth(
      afterBuys.n.usdc_balance <= reserve(afterBuys.n) + 10_000n,
      'Deposit: cash approximately 10% NAV',
    );
    const loss = initial.n.total_value + DEPOSIT - afterBuys.n.total_value;
    truth(
      loss >= 0n && loss <= 400n,
      'Deposit: only stock-unit rounding loss at zero fee',
    );

    // ---- 4. Keeper API reports the same legs for the investor's own transaction.
    await awaitApiLegs('deposit', deposit.hash, 'BUY', buys);

    // ---- 5. Simulation-only negatives (nothing signed or spent).
    const slipQuote =
      (DEPOSIT * (afterBuys.n.total_supply + 1n)) /
      (afterBuys.n.total_value + 1n);
    await expectReject('deposit slippage', 11, 'deposit', async () => ({
      from,
      usdc_amount: DEPOSIT,
      min_shares: slipQuote + 1n,
      price_update: await prices(),
    }));
    truth(
      (minted * (afterBuys.n.total_value + 1n)) /
        (afterBuys.n.total_supply + 1n) >
        afterBuys.n.usdc_balance,
      'Redeeming all minted shares exceeds idle USDC',
    );
    await expectReject(
      'redeem above idle liquidity',
      12,
      'redeem',
      async () => ({
        from,
        shares: minted,
        min_usdc: 1n,
        price_update: await prices(),
      }),
    );

    // ---- 6. Drain 90% of idle cash; the worker, not this script, must SELL.
    const beforeRedeem = await capture('before-redeem');
    const drainShares =
      (((beforeRedeem.n.usdc_balance * 9n) / 10n) *
        (beforeRedeem.n.total_supply + 1n)) /
      (beforeRedeem.n.total_value + 1n);
    truth(
      drainShares > 0n && drainShares < minted,
      'Drain redeem uses only shares minted by this run',
    );
    if (report.drainShares !== null)
      equal(drainShares, report.drainShares, 'Resumed drain shares match');
    report.drainShares = drainShares;
    const payout =
      (drainShares * (beforeRedeem.n.total_value + 1n)) /
      (beforeRedeem.n.total_supply + 1n);
    equal(
      await runner.invoke<bigint>(
        'redeem-drain-reserve',
        investor,
        vault,
        'redeem',
        {
          from,
          shares: drainShares,
          min_usdc: payout,
          price_update: await prices(),
        },
      ),
      payout,
      'USDC redemption exact payout',
    );
    const redeem = journal.state.transactions['redeem-drain-reserve'];

    // ---- 7. Four real Keeper SELL legs restore the reserve.
    const sells = await awaitLegs('reserve refill', redeem.ledger!, false);
    const afterSells = await capture('after-sells');
    truth(
      afterSells.n.usdc_balance >= reserve(afterSells.n),
      'Sell legs restore USDC reserve',
    );
    equal(
      afterSells.s.investorUsdc - beforeRedeem.s.investorUsdc,
      payout,
      'Investor receives USDC redemption',
    );
    equal(
      beforeRedeem.s.supply - afterSells.s.supply,
      drainShares,
      'Redeem burns exactly the redeemed shares',
    );
    const proceeds = sells.reduce((sum, f) => sum + BigInt(f.amountOut), 0n);
    equal(
      afterSells.s.vaultUsdc,
      beforeRedeem.s.vaultUsdc - payout + proceeds,
      'Sell proceeds arrive in vault custody',
    );
    equal(
      beforeRedeem.s.managerUsdc - afterSells.s.managerUsdc,
      proceeds,
      'Sell proceeds come from AM inventory',
    );
    for (const fill of sells) {
      const a = beforeRedeem.s.stocks.find((h) => h.token === fill.tokenIn)!;
      const b = afterSells.s.stocks.find((h) => h.token === fill.tokenIn)!;
      equal(
        a.vault - b.vault,
        BigInt(fill.amountIn),
        `Refill: custody sold ${fill.tokenIn}`,
      );
      equal(
        b.manager - a.manager,
        BigInt(fill.amountIn),
        `Refill: stock returns to inventory ${fill.tokenIn}`,
      );
    }
    await awaitApiLegs('reserve refill', redeem.hash, 'SELL', sells);

    // ---- 8. In-kind exit of the remaining shares minted by this run.
    const beforeExit = await capture('before-in-kind');
    const remaining = minted - drainShares;
    equal(
      beforeExit.s.investorShares - initial.s.investorShares,
      remaining,
      'Remaining run shares before in-kind exit',
    );
    report.inKindShares = remaining;
    const payouts = await runner.invoke<[string, bigint][]>(
      'redeem-in-kind',
      investor,
      vault,
      'redeem_in_kind',
      { from, shares: remaining },
    );
    const expectedKind: [string, bigint][] = [
      [
        usdc,
        ((beforeExit.s.vaultUsdc + 1n) * remaining) /
          (beforeExit.s.supply + 1n),
      ],
      ...beforeExit.s.stocks.map((h): [string, bigint] => [
        h.token,
        (h.vault * remaining) / (beforeExit.s.supply + 1n),
      ]),
    ];
    equal(payouts, expectedKind, 'In-kind payout preserves virtual share');

    // ---- 9. Final: the pre-existing position is untouched.
    const final = await capture('final');
    equal(
      final.s.investorShares,
      initial.s.investorShares,
      'Investor shares back to the pre-run position',
    );
    equal(final.s.supply, initial.s.supply, 'Supply back to the initial value');
    equal(
      final.s.investorUsdc - beforeExit.s.investorUsdc,
      expectedKind[0][1],
      'Investor receives in-kind USDC',
    );
    for (const [token, amount] of expectedKind.slice(1)) {
      const a = beforeExit.s.stocks.find((h) => h.token === token)!;
      const b = final.s.stocks.find((h) => h.token === token)!;
      equal(b.investor - a.investor, amount, `Investor receives ${token}`);
      equal(a.vault - b.vault, amount, `Vault pays out ${token}`);
    }
    const after = await status();
    assertKeeperIdle(after, vault);
    report.api.statusAfter = publicStatus(after);
    report.assertions.push('Keeper API idle after the smoke');

    report.assertions = [...new Set(report.assertions)];
    report.status = 'SUCCESS';
    report.completedAt = new Date().toISOString();
    journal.complete();
    save();
    console.log(
      `Week-4 smoke SUCCESS: ${report.assertions.length} assertions, ${report.fills.length} keeper fills. ${reportPath}`,
    );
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
      "contracts:e2e:week4:testnet\nTESTNET MOCK ONLY. Final acceptance smoke: 2-USDC deposit, 4 Keeper buys, reserve-draining USDC redeem, 4 Keeper sells, in-kind exit of this run's shares.\nRun the real Nest API and Keeper separately; set UNIR_SMOKE_API_URL. Single-use; never auto-replays interrupted investor actions.",
    );
    return;
  }
  check(
    args.length === 0 ||
      (args.length === 1 &&
        ['--resume-empty', '--resume-confirmed'].includes(args[0])),
    'Usage: contracts:e2e:week4:testnet [--help | --resume-empty | --resume-confirmed]',
  );
  await withScriptLock(() =>
    week4E2e(
      args[0] === '--resume-empty'
        ? 'empty'
        : args[0] === '--resume-confirmed'
          ? 'confirmed'
          : 'new',
    ),
  );
}
if (require.main === module) void main().catch(reportFailure);

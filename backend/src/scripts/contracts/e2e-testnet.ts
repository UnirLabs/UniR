import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import { Asset, Networks, Operation, xdr } from '@stellar/stellar-sdk';

import { encodeLazerPayload, mockPrices } from './lazer-payload';
import {
  assertTestnet,
  check,
  currentTimestampUs,
  loadTestnetEnv,
  reportFailure,
} from './testnet-env';
import { loadManifest, loadWasm, verifyDeployedWasm } from './testnet-manifest';
import {
  Journal,
  STATE_DIR,
  TestnetRpc,
  VaultSimulationError,
  withScriptLock,
  writePublicJson,
} from './testnet-rpc';

const UNIT = 10_000_000n;

type Nav = {
  usdc_balance: bigint;
  total_value: bigint;
  total_supply: bigint;
  nav_per_share: bigint;
  price_timestamp_us: bigint;
  holdings: {
    token: string;
    feed_id: number;
    balance: bigint;
    price: bigint;
    exponent: number;
    value: bigint;
    timestamp_us: bigint;
  }[];
};
type Snapshot = {
  supply: bigint;
  investorShares: bigint;
  vaultUsdc: bigint;
  investorUsdc: bigint;
  stocks: {
    token: string;
    vault: bigint;
    investor: bigint;
    trustline: boolean;
  }[];
};

async function e2e(): Promise<void> {
  const env = loadTestnetEnv(true);
  const investor = env.investor!;
  const from = investor.publicKey();
  await assertTestnet(env.server);
  const manifest = loadManifest(env);
  await verifyDeployedWasm(env, manifest);
  const wasm = loadWasm();
  check(
    wasm.indexVault.hash === manifest.wasmHashes.indexVault &&
      wasm.mockPythLazer.hash === manifest.wasmHashes.mockPythLazer,
    'Rebuild/deploy mismatch: E2E requires the exact locally built WASM.',
  );
  const { vault, usdc } = manifest.contracts;
  const path = resolve(STATE_DIR, `e2e-${vault}.json`);
  check(
    !existsSync(path),
    'E2E journal already exists for this vault. Do not compound or repeat a partial run; reconcile receipts and explicitly deploy a fresh vault.',
  );
  const journal = new Journal(
    path,
    JSON.stringify({ network: Networks.TESTNET, vault, investor: from }),
  );
  const runner = new TestnetRpc(env, journal);
  const reportPath = resolve(STATE_DIR, `e2e-${vault}.report.json`);
  const report = {
    version: 1,
    network: 'TESTNET',
    mockOracle: true,
    vault,
    investor: from,
    issuer: manifest.issuer,
    startedAt: new Date().toISOString(),
    status: 'RUNNING',
    snapshots: {} as Record<string, Snapshot>,
    nav: {} as Record<string, Nav>,
    assertions: [] as string[],
    negativeTests: [] as {
      name: string;
      stage: string;
      expectedCode: number;
      actualCode: number;
      stateUnchanged: boolean;
    }[],
    transactions: journal.state.transactions,
  };
  const save = () => writePublicJson(reportPath, report);
  const equal = (actual: unknown, expected: unknown, label: string) => {
    check(
      isDeepStrictEqual(actual, expected),
      `E2E assertion failed: ${label}`,
    );
    report.assertions.push(label);
  };
  const truth = (condition: boolean, label: string) => {
    check(condition, `E2E assertion failed: ${label}`);
    report.assertions.push(label);
  };
  const trustline = async (code: string) => {
    const asset = new Asset(code, manifest.issuer);
    const key = xdr.LedgerKey.trustline(
      new xdr.LedgerKeyTrustLine({
        accountId: investor.xdrAccountId(),
        asset: asset.toTrustLineXdrObject(),
      }),
    );
    const { entries } = await env.server.getLedgerEntries(key);
    if (entries.length === 0) return undefined;
    check(
      entries[0].val.type === 'trustline',
      'Unexpected trustline ledger entry type.',
    );
    return entries[0].val.value;
  };
  const snapshot = async (label: string): Promise<Snapshot> => {
    const result: Snapshot = {
      supply: await runner.read<bigint>(vault, 'total_supply'),
      investorShares: await runner.read<bigint>(vault, 'balance', {
        account: from,
      }),
      vaultUsdc: await runner.read<bigint>(usdc, 'balance', { id: vault }),
      investorUsdc: await runner.read<bigint>(usdc, 'balance', { id: from }),
      stocks: [],
    };
    for (const feed of manifest.feeds) {
      const line = await trustline(feed.code);
      result.stocks.push({
        token: feed.token,
        vault: await runner.read<bigint>(feed.token, 'balance', { id: vault }),
        investor: line ? BigInt(line.balance.toString()) : 0n,
        trustline: !!line,
      });
    }
    report.snapshots[label] = result;
    save();
    return result;
  };
  const fresh = async () => {
    const timestamp = await currentTimestampUs(env.server);
    return {
      timestamp,
      payload: encodeLazerPayload(timestamp, mockPrices(timestamp)),
    };
  };
  const nav = async (label: string, state: Snapshot): Promise<Nav> => {
    const update = await fresh();
    const result = await runner.read<Nav>(vault, 'nav', {
      price_update: update.payload,
    });
    equal(result.total_supply, state.supply, `${label}: NAV supply`);
    equal(result.usdc_balance, state.vaultUsdc, `${label}: NAV USDC custody`);
    equal(
      result.price_timestamp_us,
      update.timestamp,
      `${label}: fresh payload timestamp`,
    );
    equal(
      result.holdings.length,
      manifest.feeds.length,
      `${label}: holding count`,
    );
    let total = state.vaultUsdc;
    result.holdings.forEach((holding, index) => {
      const stock = state.stocks[index];
      equal(holding.token, stock.token, `${label}: holding token ${index}`);
      equal(
        holding.feed_id,
        manifest.feeds[index].feedId,
        `${label}: feed ${index}`,
      );
      equal(holding.balance, stock.vault, `${label}: stock custody ${index}`);
      equal(holding.price, 10000000n, `${label}: price ${index}`);
      equal(holding.exponent, -5, `${label}: exponent ${index}`);
      equal(
        holding.timestamp_us,
        update.timestamp,
        `${label}: feed timestamp ${index}`,
      );
      equal(
        holding.value,
        stock.vault * 100n,
        `${label}: $100 stock valuation ${index}`,
      );
      total += stock.vault * 100n;
    });
    equal(result.total_value, total, `${label}: total NAV formula`);
    equal(
      result.nav_per_share,
      ((total + 1n) * UNIT) / (state.supply + 1n),
      `${label}: virtual-unit NAV/share formula`,
    );
    report.nav[label] = result;
    save();
    return result;
  };
  const negative = async (
    name: string,
    expectedCode: number,
    method: string,
    args: () => Promise<object>,
  ) => {
    const before = await snapshot(`${name}-before`);
    const instanceBefore = (await env.server.getContractInstance(vault)).toXDR(
      'base64',
    );
    let rejected = false;
    try {
      await runner.read(vault, method, await args(), from);
    } catch (error) {
      if (!(error instanceof VaultSimulationError)) throw error;
      equal(error.code, expectedCode, `${name}: exact root contract error`);
      rejected = true;
    }
    truth(rejected, `${name}: must reject during simulation (never submitted)`);
    equal(
      await snapshot(`${name}-after`),
      before,
      `${name}: all balances and supply unchanged`,
    );
    equal(
      (await env.server.getContractInstance(vault)).toXDR('base64'),
      instanceBefore,
      `${name}: config/oracle timestamps unchanged`,
    );
    report.negativeTests.push({
      name,
      stage: 'simulation-only',
      expectedCode,
      actualCode: expectedCode,
      stateUnchanged: true,
    });
    save();
  };

  save();
  try {
    equal(
      await runner.read(vault, 'config'),
      {
        admin: manifest.issuer,
        max_price_age_secs: 300n,
        oracle: manifest.contracts.oracle,
        paused: false,
        usdc,
      },
      'Exact vault configuration',
    );
    equal(
      await runner.read(vault, 'constituents'),
      manifest.feeds.map((feed) => ({
        decimals: 7,
        feed_id: feed.feedId,
        token: feed.token,
        weight_bps: 2500,
      })),
      'Exact equal-weight constituent configuration',
    );
    equal(
      await runner.read(vault, 'name'),
      'UniR US Leaders Index',
      'Share token name',
    );
    equal(await runner.read(vault, 'symbol'), 'uIDX', 'Share token symbol');
    equal(await runner.read(vault, 'decimals'), 7, 'Share token decimals');
    const initial = await snapshot('initial');
    truth(
      initial.supply === 0n && initial.investorShares === 0n,
      'No shares from a previous run',
    );
    truth(
      initial.vaultUsdc === 0n &&
        initial.stocks.every((stock) => stock.vault === 0n),
      'Vault has no donations or virtual-share dust from a prior run',
    );
    truth(
      initial.investorUsdc >= 3n * UNIT,
      'Investor has at least 3 real testnet USDC',
    );
    await nav('initial', initial);

    const firstUpdate = await fresh();
    const firstShares = await runner.invoke<bigint>(
      'deposit-2-usdc',
      investor,
      vault,
      'deposit',
      {
        from,
        usdc_amount: 2n * UNIT,
        min_shares: 2n * UNIT,
        price_update: firstUpdate.payload,
      },
    );
    equal(firstShares, 2n * UNIT, 'First deposit mint formula');
    const first = await snapshot('first-deposit');
    equal(
      first,
      {
        ...initial,
        supply: firstShares,
        investorShares: firstShares,
        vaultUsdc: 2n * UNIT,
        investorUsdc: initial.investorUsdc - 2n * UNIT,
      },
      'First deposit balance deltas',
    );
    equal(
      (await nav('first-deposit', first)).nav_per_share,
      UNIT,
      'First deposit NAV/share is $1',
    );

    for (const feed of manifest.feeds) {
      await runner.invoke('mint-' + feed.code, env.admin, feed.token, 'mint', {
        to: vault,
        amount: 50_000n,
      });
    }
    const donated = await snapshot('stocks-minted');
    equal(
      donated,
      {
        ...first,
        stocks: first.stocks.map((stock) => ({ ...stock, vault: 50_000n })),
      },
      'Mint exactly 0.005 of each stock directly to vault',
    );
    const beforeSecond = await nav('stocks-minted', donated);
    equal(beforeSecond.total_value, 4n * UNIT, 'Stock donation adds $2 NAV');
    const expectedSecond =
      (UNIT * (donated.supply + 1n)) / (beforeSecond.total_value + 1n);
    const secondUpdate = await fresh();
    const secondShares = await runner.invoke<bigint>(
      'deposit-1-usdc',
      investor,
      vault,
      'deposit',
      {
        from,
        usdc_amount: UNIT,
        min_shares: expectedSecond,
        price_update: secondUpdate.payload,
      },
    );
    equal(
      secondShares,
      expectedSecond,
      'Second deposit exact virtual-unit mint formula',
    );
    truth(
      secondShares * 2n < firstShares,
      'Second deposit buys fewer shares per USDC after stock donation',
    );
    const second = await snapshot('second-deposit');
    equal(
      second,
      {
        ...donated,
        supply: firstShares + secondShares,
        investorShares: firstShares + secondShares,
        vaultUsdc: 3n * UNIT,
        investorUsdc: initial.investorUsdc - 3n * UNIT,
      },
      'Second deposit balance deltas',
    );
    const secondNav = await nav('second-deposit', second);

    await negative('older-per-feed', 9, 'deposit', async () => {
      const update = await fresh();
      const feeds = mockPrices(update.timestamp);
      truth(
        update.timestamp >= secondUpdate.timestamp,
        'Old-feed rejection cannot be caused by an older envelope timestamp',
      );
      truth(
        update.timestamp - secondUpdate.timestamp < 240_000_000n,
        'Old-feed test fixture remains fresh within max age',
      );
      feeds[0].timestampUs = secondUpdate.timestamp - 1n;
      return {
        from,
        usdc_amount: UNIT,
        min_shares: 0n,
        price_update: encodeLazerPayload(update.timestamp, feeds),
      };
    });
    await negative('stale-payload', 7, 'deposit', async () => {
      const timestamp = (await fresh()).timestamp - 600_000_000n;
      return {
        from,
        usdc_amount: UNIT,
        min_shares: 0n,
        price_update: encodeLazerPayload(timestamp, mockPrices(timestamp)),
      };
    });
    await negative('stale-per-feed', 7, 'deposit', async () => {
      const update = await fresh();
      const feeds = mockPrices(update.timestamp);
      feeds[0].timestampUs -= 600_000_000n;
      return {
        from,
        usdc_amount: UNIT,
        min_shares: 0n,
        price_update: encodeLazerPayload(update.timestamp, feeds),
      };
    });
    const fullRedemption =
      (second.investorShares * (secondNav.total_value + 1n)) /
      (second.supply + 1n);
    truth(
      fullRedemption > second.vaultUsdc,
      'Full USDC redemption exceeds available liquidity',
    );
    await negative('insufficient-liquidity', 12, 'redeem', async () => ({
      from,
      shares: second.investorShares,
      min_usdc: 0n,
      price_update: (await fresh()).payload,
    }));
    const prospectiveShares =
      (UNIT * (second.supply + 1n)) / (secondNav.total_value + 1n);
    await negative('deposit-slippage', 11, 'deposit', async () => ({
      from,
      usdc_amount: UNIT,
      min_shares: prospectiveShares + 1n,
      price_update: (await fresh()).payload,
    }));
    const roundingNumerator = 3n * (second.supply + 1n);
    truth(
      roundingNumerator / (secondNav.total_value + 1n) > 0n &&
        roundingNumerator % (secondNav.total_value + 1n) >
          roundingNumerator / 10_000n,
      'Rounding test has nonzero shares but loses more than 1bp',
    );
    await negative('deposit-rounding-over-1bp', 11, 'deposit', async () => ({
      from,
      usdc_amount: 3n,
      min_shares: 0n,
      price_update: (await fresh()).payload,
    }));

    const partialShares = UNIT / 2n;
    const partialPayout =
      (partialShares * (secondNav.total_value + 1n)) / (second.supply + 1n);
    truth(
      partialPayout > 0n && partialPayout <= second.vaultUsdc,
      'Partial redemption is liquid',
    );
    await negative('redeem-slippage', 11, 'redeem', async () => ({
      from,
      shares: partialShares,
      min_usdc: partialPayout + 1n,
      price_update: (await fresh()).payload,
    }));
    const redeemed = await runner.invoke<bigint>(
      'redeem-partial-usdc',
      investor,
      vault,
      'redeem',
      {
        from,
        shares: partialShares,
        min_usdc: partialPayout,
        price_update: (await fresh()).payload,
      },
    );
    equal(redeemed, partialPayout, 'Partial redemption virtual-unit formula');
    const partial = await snapshot('partial-redemption');
    equal(
      partial,
      {
        ...second,
        supply: second.supply - partialShares,
        investorShares: second.investorShares - partialShares,
        vaultUsdc: second.vaultUsdc - partialPayout,
        investorUsdc: second.investorUsdc + partialPayout,
      },
      'Partial redemption balance deltas',
    );
    await nav('partial-redemption', partial);

    const operations: xdr.Operation[] = [];
    for (const feed of manifest.feeds) {
      const line = await trustline(feed.code);
      if (!line)
        operations.push(
          Operation.changeTrust({
            asset: new Asset(feed.code, manifest.issuer),
            limit: '1000',
          }),
        );
      else
        truth(
          (line.flags & 1) !== 0 &&
            BigInt(line.limit.toString()) - BigInt(line.balance.toString()) >=
              50_000n,
          `${feed.code}: existing trustline authorized with sufficient limit`,
        );
    }
    if (operations.length)
      await runner.send(
        'investor-stock-trustlines',
        investor,
        operations,
        false,
      );
    const beforeKind = await snapshot('before-in-kind');
    truth(
      beforeKind.stocks.every((stock) => stock.trustline),
      'All stock trustlines exist before in-kind redemption',
    );
    equal(
      beforeKind,
      {
        ...partial,
        stocks: partial.stocks.map((stock) => ({ ...stock, trustline: true })),
      },
      'Trustlines do not move basket balances',
    );
    const remaining = beforeKind.investorShares;
    const denominator = beforeKind.supply + 1n;
    const usdcPayout = ((beforeKind.vaultUsdc + 1n) * remaining) / denominator;
    const stockPayouts = beforeKind.stocks.map(
      (stock) => (stock.vault * remaining) / denominator,
    );
    const payouts = await runner.invoke<[string, bigint][]>(
      'redeem-all-remaining-in-kind',
      investor,
      vault,
      'redeem_in_kind',
      { from, shares: remaining },
    );
    equal(
      payouts,
      [
        [usdc, usdcPayout],
        ...beforeKind.stocks.map((stock, index) => [
          stock.token,
          stockPayouts[index],
        ]),
      ],
      'In-kind payout formula: virtual USDC unit and virtual share, no virtual stock unit',
    );
    const final = await snapshot('final');
    equal(
      final,
      {
        ...beforeKind,
        supply: 0n,
        investorShares: 0n,
        vaultUsdc: beforeKind.vaultUsdc - usdcPayout,
        investorUsdc: beforeKind.investorUsdc + usdcPayout,
        stocks: beforeKind.stocks.map((stock, index) => ({
          ...stock,
          vault: stock.vault - stockPayouts[index],
          investor: stock.investor + stockPayouts[index],
        })),
      },
      'In-kind exact balance deltas and all real shares burned',
    );
    equal(
      final.vaultUsdc,
      1n,
      'One virtual-share USDC stroop remains (not swept)',
    );
    truth(
      final.stocks.every((stock) => stock.vault === 1n),
      'One unit of each stock remains as virtual-share dust',
    );
    equal(
      final.investorUsdc + final.vaultUsdc,
      initial.investorUsdc,
      'USDC conservation across all deposits/redemptions',
    );
    final.stocks.forEach((stock, index) =>
      equal(
        stock.investor + stock.vault,
        initial.stocks[index].investor + 50_000n,
        `Stock conservation ${index}`,
      ),
    );
    await nav('final', final);
    for (const [label, receipt] of Object.entries(journal.state.transactions)) {
      truth(
        receipt.status === 'SUCCESS',
        `${label}: confirmed SUCCESS, not merely accepted`,
      );
      if (label !== 'investor-stock-trustlines')
        truth(
          receipt.sourceAccountAuth > 0,
          `${label}: source-account authorization plus verified transaction signature`,
        );
    }
    journal.complete();
    report.status = 'SUCCESS';
    save();
    console.log(`E2E assertions passed. Public report: ${reportPath}`);
  } catch (error) {
    report.status = 'STOPPED';
    save();
    throw error;
  }
}

export async function main(args = process.argv.slice(2)): Promise<void> {
  if (args.length === 1 && args[0] === '--help') {
    console.log(
      'contracts:e2e:testnet\nUses 3 testnet USDC, donates mock stocks, tests rejections and redeems. Requires a pristine mock vault; never automatically reruns.',
    );
    return;
  }
  check(args.length === 0, 'Usage: contracts:e2e:testnet');
  await withScriptLock(e2e);
}

if (require.main === module) void main().catch(reportFailure);

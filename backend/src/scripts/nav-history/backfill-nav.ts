/**
 * Synthesizes hourly NAV/share history from the public deployment `createdAt` up to the
 * first LIVE snapshot (or now), shaped by Yahoo hourly closes of the basket and anchored
 * so the last backfill point equals the first live NAV/share (no jump at the seam).
 *
 * Dry-run by default; `--apply` deletes every kind=BACKFILL row for the vault from the
 * launch onward (including rows an earlier run wrote past today's seam) and inserts the
 * new series, in one transaction, so reruns are idempotent. LIVE rows are never touched.
 * Never signs or submits anything.
 *
 * A run made before the first LIVE sample anchors to the simulated NAV at that moment and
 * ends at "now". Rerun `--apply` once after the sampler stores its first LIVE row: that
 * re-anchors the series to the first LIVE NAV/share and removes backfill rows that would
 * otherwise overlap the live series (closes the seam).
 *
 *   pnpm --filter @unir/backend nav:backfill            # dry run
 *   pnpm --filter @unir/backend nav:backfill --apply    # write
 */
import { Networks } from '@stellar/stellar-sdk';
import { DataSource, type DataSourceOptions } from 'typeorm';

import {
  createMarketPriceConfig,
  createMarketPriceService,
} from '@/libs/market-price/market-price.config';
import {
  DEFAULT_YAHOO_BASE_URL,
  DEFAULT_YAHOO_TIMEOUT_MS,
  YAHOO_USER_AGENT,
} from '@/libs/market-price/yahoo-price.provider';
import {
  keeperManifestPath,
  loadKeeperDeployment,
  type KeeperDeployment,
} from '@/libs/soroban/keeper-deployment';
import { check, reportFailure } from '@/libs/soroban/testnet-safety';
import { VaultReader } from '@/libs/soroban/vault-reader';

import {
  anchorToSeam,
  basketIndex,
  carryForward,
  DEFAULT_RESERVE_BPS,
  hourlyGrid,
  parseYahooHourly,
  randomWalkPrices,
  seedFrom,
} from './backfill-index';

export const BACKFILL_ACTOR = 'script:nav-backfill';
export type BackfillSource = 'yahoo-hourly' | 'random-walk';
export type BackfillPlan = {
  source: BackfillSource;
  fallbackReason: string | null;
  points: { t: Date; navPerShare: bigint }[];
};

export function usage(): string {
  return [
    'Usage: pnpm --filter @unir/backend nav:backfill [--dry-run | --apply]',
    '',
    'Dry-run by default: prints the window, point count, price source and seam value.',
    '--apply replaces all kind=BACKFILL nav_snapshot rows from launch onward (idempotent).',
    'If run before the first LIVE sample, rerun --apply once after it to close the seam.',
  ].join('\n');
}

export function parseArgs(argv: readonly string[]): {
  apply: boolean;
  help: boolean;
} {
  const known = new Set(['--dry-run', '--apply', '--help']);
  check(
    argv.every((arg) => known.has(arg)),
    `Unknown argument.\n${usage()}`,
  );
  check(
    !(argv.includes('--apply') && argv.includes('--dry-run')),
    `Choose either --dry-run or --apply.\n${usage()}`,
  );
  return { apply: argv.includes('--apply'), help: argv.includes('--help') };
}

export async function fetchYahooHourly(
  code: string,
  fetchImpl: typeof fetch = fetch,
): Promise<unknown> {
  const url = `${DEFAULT_YAHOO_BASE_URL}/v8/finance/chart/${encodeURIComponent(code)}?interval=1h&range=3mo`;
  const response = await fetchImpl(url, {
    method: 'GET',
    headers: { Accept: 'application/json', 'User-Agent': YAHOO_USER_AGENT },
    signal: AbortSignal.timeout(DEFAULT_YAHOO_TIMEOUT_MS * 3),
  });
  if (!response.ok)
    throw new Error(
      `Yahoo hourly request failed for ${code} (HTTP ${response.status}).`,
    );
  return response.json();
}

/** Yahoo-shaped (or seeded random-walk) NAV/share points anchored at the seam. */
export async function buildBackfill(input: {
  start: Date;
  end: Date;
  anchor: bigint;
  feeds: readonly { code: string; weightBps: number }[];
  seed: number;
  reserveBps?: number;
  fetchImpl?: typeof fetch;
}): Promise<BackfillPlan> {
  const grid = hourlyGrid(input.start, input.end);
  if (grid.length === 0)
    return { source: 'yahoo-hourly', fallbackReason: null, points: [] };
  const reserveBps = input.reserveBps ?? DEFAULT_RESERVE_BPS;
  let source: BackfillSource = 'yahoo-hourly';
  let fallbackReason: string | null = null;
  let index: bigint[];
  try {
    const aligned = await Promise.all(
      input.feeds.map(async (feed) => ({
        weightBps: feed.weightBps,
        prices: carryForward(
          parseYahooHourly(
            await fetchYahooHourly(feed.code, input.fetchImpl),
            feed.code,
          ),
          grid,
        ),
      })),
    );
    index = basketIndex(aligned, reserveBps);
  } catch (error) {
    source = 'random-walk';
    fallbackReason =
      error instanceof Error ? error.message : 'Yahoo request failed.';
    index = basketIndex(
      [{ weightBps: 10_000, prices: randomWalkPrices(grid, input.seed) }],
      reserveBps,
    );
  }
  const nav = anchorToSeam(index, input.anchor);
  return {
    source,
    fallbackReason,
    points: grid.map((t, k) => ({ t, navPerShare: nav[k] })),
  };
}

async function currentNav(manifest: KeeperDeployment): Promise<bigint> {
  const rpcUrl = process.env.STELLAR_RPC_URL ?? '';
  check(/^https:\/\//.test(rpcUrl), 'STELLAR_RPC_URL must use HTTPS.');
  const reader = new VaultReader({
    manifest,
    rpcUrl,
    marketPrice: createMarketPriceService(
      createMarketPriceConfig(process.env),
      { feeds: manifest.feeds },
    ),
  });
  const reading = await reader.nav();
  check(
    reading.priceSource !== 'fallback',
    'Market prices unavailable (fallback quotes); cannot anchor the seam. Rerun later.',
  );
  return reading.navPerShare;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) return void console.log(usage());
  check(
    process.env.STELLAR_NETWORK === 'TESTNET' &&
      process.env.STELLAR_NETWORK_PASSPHRASE === Networks.TESTNET,
    'Only the exact TESTNET configuration is allowed.',
  );
  const manifest = loadKeeperDeployment(
    keeperManifestPath(process.env.KEEPER_MANIFEST_PATH),
  );
  const vault = manifest.contracts.vault;
  const start = new Date(manifest.createdAt);

  // Late imports keep `--help` and unit tests free of entity/database loading.
  const { AppDataSource } = await import('@/database/data-source');
  const { NavSnapshot, NavSnapshotKind } =
    await import('@/background/nav-history/nav-snapshot.entity');
  const database = new DataSource({
    ...AppDataSource.options,
    entities: [NavSnapshot],
    migrations: [],
    logging: false,
    poolSize: 2,
  } as DataSourceOptions);
  await database.initialize();
  try {
    const repo = database.getRepository(NavSnapshot);
    const firstLive = await repo.findOne({
      where: { vault, kind: NavSnapshotKind.LIVE },
      select: { sampledAt: true, navPerShare: true },
      order: { sampledAt: 'ASC' },
    });
    const end = firstLive?.sampledAt ?? new Date();
    const anchor = firstLive
      ? BigInt(firstLive.navPerShare)
      : await currentNav(manifest);
    const plan = await buildBackfill({
      start,
      end,
      anchor,
      feeds: manifest.feeds,
      seed: seedFrom(vault),
    });
    // Scope is every BACKFILL row from launch onward, not just [start, end): an earlier
    // run made before the first LIVE sample may have written rows past today's seam.
    const scope = repo
      .createQueryBuilder()
      .where('vault = :vault', { vault })
      .andWhere('kind = :kind', { kind: NavSnapshotKind.BACKFILL })
      .andWhere('sampled_at >= :start', { start });
    const existing = await scope.clone().getCount();
    const existingPastSeam = await scope
      .clone()
      .andWhere('sampled_at >= :end', { end })
      .getCount();

    let deleted = 0;
    if (args.apply) {
      await database.transaction(async (manager) => {
        const removed = await manager
          .createQueryBuilder()
          .delete()
          .from(NavSnapshot)
          .where('vault = :vault', { vault })
          .andWhere('kind = :kind', { kind: NavSnapshotKind.BACKFILL })
          .andWhere('sampled_at >= :start', { start })
          .execute();
        deleted = removed.affected ?? 0;
        const rows = plan.points.map((p) =>
          Object.assign(new NavSnapshot(), {
            vault,
            sampledAt: p.t,
            ledger: null,
            navPerShare: p.navPerShare.toString(),
            totalValue: null,
            totalSupply: null,
            usdcBalance: null,
            priceSource: plan.source,
            kind: NavSnapshotKind.BACKFILL,
            createdBy: BACKFILL_ACTOR,
            updatedBy: BACKFILL_ACTOR,
          }),
        );
        for (let i = 0; i < rows.length; i += 500) {
          // Never overwrite a LIVE row that happens to share a timestamp.
          await manager
            .createQueryBuilder()
            .insert()
            .into(NavSnapshot)
            .values(rows.slice(i, i + 500))
            .orIgnore()
            .execute();
        }
      });
    }
    const first = plan.points[0];
    const last = plan.points[plan.points.length - 1];
    console.log(
      JSON.stringify(
        {
          kind: 'nav-history-backfill',
          mode: args.apply ? 'apply' : 'dry-run',
          vault,
          window: {
            start: start.toISOString(),
            end: end.toISOString(),
            endsAt: firstLive ? 'first LIVE snapshot' : 'now',
          },
          source: plan.source,
          fallbackReason: plan.fallbackReason,
          points: plan.points.length,
          seamNavPerShare: anchor.toString(),
          firstPoint: first && {
            t: first.t.toISOString(),
            navPerShare: first.navPerShare.toString(),
          },
          lastPoint: last && {
            t: last.t.toISOString(),
            navPerShare: last.navPerShare.toString(),
          },
          existingBackfillRows: existing,
          existingBackfillRowsPastSeam: existingPastSeam,
          deleted,
          backfillRowsAfter: args.apply
            ? await scope.clone().getCount()
            : existing,
          backfillRowsPastSeamAfter: args.apply
            ? await scope
                .clone()
                .andWhere('sampled_at >= :end', { end })
                .getCount()
            : existingPastSeam,
          liveRows: await repo.count({
            where: { vault, kind: NavSnapshotKind.LIVE },
          }),
        },
        null,
        2,
      ),
    );
    if (!args.apply) console.log('Dry run only. Rerun with --apply to write.');
  } finally {
    await database.destroy();
  }
}

if (require.main === module) void main().catch(reportFailure);

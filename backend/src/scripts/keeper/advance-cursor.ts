/**
 * Operator-only, evidence-gated Keeper cursor advance across an RPC retention gap.
 *
 * The worker deliberately refuses to clamp its cursor to RPC retention. When a saved
 * cursor falls behind `oldestLedger`, this script proves the gap contains **no vault
 * events** (Stellar Expert archive + an RPC scan of the full retention window) and,
 * only with `--confirm`, moves the cursor forward in one compare-and-set transaction.
 * Dry-run by default. Never resets the database, never signs or submits.
 */
import { resolve } from 'node:path';

import { Networks, rpc } from '@stellar/stellar-sdk';
import { DataSource, In, type DataSourceOptions } from 'typeorm';

import {
  keeperManifestPath,
  loadKeeperDeployment,
} from '../../libs/soroban/keeper-deployment';
import {
  check,
  PublicError,
  reportFailure,
  RPC_TIMEOUT_MS,
} from '../../libs/soroban/testnet-safety';
import { STATE_DIR, writePublicJson } from '../contracts/testnet-rpc';

export const SCAN_WINDOW = 10_000;
/** Ledgers skipped above `oldestLedger` so retention cannot move under the first request. */
export const RETENTION_MARGIN = 20;
export const EXPERT_API = 'https://api.stellar.expert/explorer/testnet';
const UNRESOLVED = [1, 2, 4, 5]; // PLANNED, SUBMITTED, FAILED, EXPIRED (keeper.entity.ts)

export type CursorSnapshot = {
  vault: string;
  lastLedger: string;
  cursor: string | null;
};
export type ExpertEvidence = {
  latestEventId: string;
  latestEventLedger: number;
  latestEventTs: number | null;
};
export type ScanEvidence = {
  oldestLedger: number;
  latestLedger: number;
  scannedFrom: number;
  scannedThrough: number;
  pages: number;
  events: number;
};
export type GateInput = {
  saved: CursorSnapshot | null;
  unresolvedIntents: number;
  unprocessedEvents: number;
  expert: ExpertEvidence | null;
  scan: ScanEvidence;
};
export type GateResult =
  | { status: 'NO_GAP' }
  | { status: 'BLOCKED'; failures: string[] }
  | { status: 'READY'; newLastLedger: number };

/** Stellar Expert event ids start with a TOID; its high 32 bits are the ledger sequence. */
export function decodeExpertLedger(id: string): number {
  const match = /^(\d{1,20})-\d+$/.exec(id);
  check(match, 'Unexpected Stellar Expert event id.');
  const ledger = Number(BigInt(match[1]) >> 32n);
  check(
    Number.isSafeInteger(ledger) && ledger > 0,
    'Invalid Stellar Expert event ledger.',
  );
  return ledger;
}

export async function latestArchivedEvent(
  vault: string,
  fetchFn: typeof fetch = fetch,
): Promise<ExpertEvidence | null> {
  let response: Response;
  try {
    response = await fetchFn(
      `${EXPERT_API}/contract/${vault}/events?order=desc&limit=1`,
      { signal: AbortSignal.timeout(RPC_TIMEOUT_MS) },
    );
  } catch {
    throw new PublicError('Stellar Expert request failed or timed out; rerun.');
  }
  check(response.ok, `Stellar Expert returned HTTP ${response.status}.`);
  const body = (await response.json()) as {
    _embedded?: {
      records?: { id?: unknown; ts?: unknown; contract?: unknown }[];
    };
  };
  const records = body?._embedded?.records;
  check(Array.isArray(records), 'Unexpected Stellar Expert response.');
  if (records.length === 0) return null;
  const [record] = records;
  check(
    typeof record.id === 'string' && record.contract === vault,
    'Unexpected Stellar Expert event record.',
  );
  return {
    latestEventId: record.id,
    latestEventLedger: decodeExpertLedger(record.id),
    latestEventTs: typeof record.ts === 'number' ? record.ts : null,
  };
}

/** Scans the whole current retention window; any vault event aborts the advance. */
export async function scanRetention(
  server: Pick<rpc.Server, 'getHealth' | 'getEvents'>,
  vault: string,
): Promise<ScanEvidence> {
  const health = await server.getHealth();
  check(health.status === 'healthy', 'RPC is not healthy.');
  const scannedFrom = health.oldestLedger + RETENTION_MARGIN;
  const scannedThrough = health.latestLedger;
  check(scannedFrom <= scannedThrough, 'RPC retention window is too small.');
  let pages = 0;
  let events = 0;
  for (let start = scannedFrom; start <= scannedThrough; start += SCAN_WINDOW) {
    const endLedger = Math.min(start + SCAN_WINDOW, scannedThrough + 1);
    let page: rpc.Api.GetEventsResponse;
    try {
      page = await server.getEvents({
        filters: [{ type: 'contract', contractIds: [vault] }],
        startLedger: start,
        endLedger,
        limit: 100,
      });
    } catch {
      throw new PublicError(
        `RPC getEvents failed for ledgers ${start}-${endLedger - 1}; rerun.`,
      );
    }
    check(
      page.oldestLedger <= start && page.latestLedger >= endLedger - 1,
      'RPC retention moved during the scan; rerun.',
    );
    pages++;
    events += page.events.length;
    if (page.events.length) break;
  }
  return {
    oldestLedger: health.oldestLedger,
    latestLedger: health.latestLedger,
    scannedFrom,
    scannedThrough,
    pages,
    events,
  };
}

export function evaluateGates(input: GateInput): GateResult {
  const { saved, expert, scan } = input;
  if (!saved) return { status: 'BLOCKED', failures: ['No saved cursor.'] };
  const lastLedger = Number(saved.lastLedger);
  const resume = lastLedger + (saved.cursor ? 0 : 1);
  if (resume >= scan.oldestLedger) return { status: 'NO_GAP' };
  const failures: string[] = [];
  if (input.unresolvedIntents > 0)
    failures.push(`${input.unresolvedIntents} unresolved swap intent(s).`);
  if (input.unprocessedEvents > 0)
    failures.push(`${input.unprocessedEvents} unprocessed vault event(s).`);
  if (!expert) failures.push('Stellar Expert reports no vault events.');
  else if (
    expert.latestEventLedger > lastLedger ||
    (saved.cursor !== null && expert.latestEventLedger >= lastLedger)
  )
    failures.push(
      `Archive has a vault event at ledger ${expert.latestEventLedger} after the saved cursor ${lastLedger}.`,
    );
  if (scan.events > 0)
    failures.push(`${scan.events} vault event(s) inside RPC retention.`);
  if (scan.scannedThrough <= lastLedger)
    failures.push('Scan does not extend beyond the saved cursor.');
  return failures.length
    ? { status: 'BLOCKED', failures }
    : { status: 'READY', newLastLedger: scan.scannedThrough };
}

export function assertUnchanged(
  before: CursorSnapshot,
  current: CursorSnapshot | null,
): void {
  check(
    current !== null &&
      String(current.lastLedger) === String(before.lastLedger) &&
      (current.cursor ?? null) === (before.cursor ?? null),
    'Cursor changed since the evidence was collected; is the worker running? Stop it and rerun.',
  );
}

function usage(): string {
  return [
    'Usage: pnpm --filter @unir/backend keeper:cursor:advance [--confirm]',
    '',
    'Dry-run by default. Proves the gap between the saved Keeper cursor and RPC retention',
    'contains no vault events (Stellar Expert + full RPC retention scan), then with',
    '--confirm advances the cursor in one compare-and-set transaction. Stop the worker first.',
  ].join('\n');
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.includes('--help')) return void console.log(usage());
  check(
    args.every((arg) => arg === '--confirm'),
    `Unknown argument.\n${usage()}`,
  );
  const confirm = args.includes('--confirm');
  check(
    process.env.STELLAR_NETWORK === 'TESTNET' &&
      process.env.STELLAR_NETWORK_PASSPHRASE === Networks.TESTNET,
    'Only the exact TESTNET configuration is allowed.',
  );
  const rpcUrl = process.env.STELLAR_RPC_URL ?? '';
  check(/^https:\/\//.test(rpcUrl), 'STELLAR_RPC_URL must use HTTPS.');
  const manifest = loadKeeperDeployment(
    keeperManifestPath(process.env.KEEPER_MANIFEST_PATH),
  );
  const vault = manifest.contracts.vault;
  const server = new rpc.Server(rpcUrl, { timeout: RPC_TIMEOUT_MS });
  check(
    (await server.getNetwork()).passphrase === Networks.TESTNET,
    'RPC network passphrase is not TESTNET.',
  );

  // Late imports keep `--help` and unit tests free of entity/database loading.
  const { AppDataSource } = await import('../../database/data-source');
  const { KeeperCursor, SwapIntent, VaultEvent } =
    await import('../../background/keeper/keeper.entity');
  const database = new DataSource({
    ...AppDataSource.options,
    entities: [KeeperCursor, SwapIntent, VaultEvent],
    migrations: [],
    logging: false,
    poolSize: 2,
  } as DataSourceOptions);
  await database.initialize();
  try {
    const read = async (manager = database.manager) => {
      const row = await manager.findOne(KeeperCursor, { where: { vault } });
      return row
        ? { vault, lastLedger: String(row.lastLedger), cursor: row.cursor }
        : null;
    };
    const saved = await read();
    const unresolvedIntents = await database.manager.count(SwapIntent, {
      where: { vault, status: In(UNRESOLVED) },
    });
    const unprocessedEvents = await database.manager.count(VaultEvent, {
      where: { vault, processed: false },
    });
    const expert = await latestArchivedEvent(vault);
    const scan = await scanRetention(server, vault);
    const result = evaluateGates({
      saved,
      unresolvedIntents,
      unprocessedEvents,
      expert,
      scan,
    });
    let applied = false;
    if (result.status === 'READY' && confirm) {
      await database.transaction(async (manager) => {
        const current = await manager
          .getRepository(KeeperCursor)
          .createQueryBuilder('c')
          .setLock('pessimistic_write')
          .where('c.vault = :vault', { vault })
          .getOne();
        assertUnchanged(
          saved,
          current && {
            vault,
            lastLedger: String(current.lastLedger),
            cursor: current.cursor,
          },
        );
        await manager.update(
          KeeperCursor,
          { vault },
          {
            lastLedger: String(result.newLastLedger),
            cursor: null,
            updatedBy: 'operator:keeper-cursor-advance',
          },
        );
      });
      applied = true;
    }
    const createdAt = new Date().toISOString();
    const evidence = {
      kind: 'keeper-cursor-advance',
      createdAt,
      network: 'TESTNET',
      manifestVersion: manifest.version,
      vault,
      saved: saved && {
        lastLedger: saved.lastLedger,
        partialPageCursor: saved.cursor !== null,
      },
      unresolvedIntents,
      unprocessedEvents,
      archive: { source: 'stellar.expert', ...expert },
      rpcRetentionScan: scan,
      result,
      confirmed: confirm,
      applied,
    };
    const path = resolve(
      STATE_DIR,
      `keeper-cursor-advance-${createdAt.replace(/[:.]/g, '-')}.json`,
    );
    writePublicJson(path, evidence);
    console.log(JSON.stringify(evidence, null, 2));
    console.log(`Evidence: ${path}`);
    if (result.status === 'BLOCKED')
      throw new PublicError(`Blocked: ${result.failures.join(' ')}`);
    if (result.status === 'READY' && !confirm)
      console.log(
        'Dry run only. Review the evidence, stop the worker, then rerun with --confirm.',
      );
  } finally {
    await database.destroy();
  }
}

if (require.main === module) void main().catch(reportFailure);

import { rpc, scValToNative } from '@stellar/stellar-sdk';

import { check } from '@/libs/soroban/testnet-safety';

import type { KeeperStore } from './keeper-store';
import { KeeperEventType, type VaultEvent } from './keeper.entity';

export const EVENT_PAGE_SIZE = 100;
// Stellar RPC bounds each search window independently of its event-count limit.
export const EVENT_LEDGER_SCAN_LIMIT = 10_000;
const eventTypes: Record<string, KeeperEventType> = {
  deposit: KeeperEventType.DEPOSIT,
  redeem: KeeperEventType.REDEEM,
  redeem_in_kind: KeeperEventType.REDEEM_IN_KIND,
  swap_executed: KeeperEventType.SWAP_EXECUTED,
};
function decode(
  vault: string,
  event: rpc.Api.EventResponse,
  observe: boolean,
): Partial<VaultEvent> | null {
  if (event.inSuccessfulContractCall === false) return null;
  check(
    event.type === 'contract' && event.contractId?.contractId() === vault,
    'Unexpected event contract.',
  );
  const topic = event.topic[0] && scValToNative(event.topic[0]);
  const type = typeof topic === 'string' ? eventTypes[topic] : undefined;
  if (!type) return null;
  check(
    /^[a-f0-9]{64}$/.test(event.txHash) &&
      event.id.length > 0 &&
      event.id.length <= 140,
    'Invalid event identity.',
  );
  const payload = JSON.parse(
    JSON.stringify(
      {
        topics: event.topic.map(scValToNative),
        data: scValToNative(event.value),
      },
      (_key, value) => (typeof value === 'bigint' ? value.toString() : value),
    ),
  );
  return {
    vault,
    eventId: `${vault}:${event.id}`,
    type,
    txHash: event.txHash,
    ledger: String(event.ledger),
    payload,
    // Observed events belong to another signer: never plan swaps for them here.
    processed: observe || type === KeeperEventType.SWAP_EXECUTED,
  };
}

/**
 * No planning until caught up. Each page and its progress are one durable transaction.
 * `observe` stores every event as already processed (ingest-only mode).
 */
export async function ingestEvents(
  server: Pick<rpc.Server, 'getEvents' | 'getHealth'>,
  store: Pick<KeeperStore, 'cursor' | 'ingest'>,
  vault: string,
  startLedger: number,
  maxPages = 20,
  observe = false,
): Promise<boolean> {
  let saved = await store.cursor(vault);
  for (let page = 0; page < maxPages; page++) {
    const health = await server.getHealth();
    const start = saved
      ? Number(saved.lastLedger) + (saved.cursor ? 0 : 1)
      : startLedger;
    check(
      Number.isSafeInteger(start) && start >= health.oldestLedger,
      'Keeper event history gap; manual backfill required (no retention clamping).',
    );
    if (start > health.latestLedger) return true;
    const endLedger = Math.min(
      health.latestLedger + 1,
      start + EVENT_LEDGER_SCAN_LIMIT,
    );
    const response = await server.getEvents({
      filters: [{ type: 'contract', contractIds: [vault] }],
      limit: EVENT_PAGE_SIZE,
      ...(saved?.cursor
        ? { cursor: saved.cursor }
        : { startLedger: start, endLedger }),
    });
    check(
      response.oldestLedger <= start && response.latestLedger >= start,
      'Keeper event history moved outside provider retention.',
    );
    check(
      response.events.length <= EVENT_PAGE_SIZE &&
        typeof response.cursor === 'string' &&
        response.cursor.length > 0,
      'Invalid RPC event page.',
    );
    check(
      response.events.every(
        (e, index) =>
          e.ledger >= start &&
          e.ledger <= response.latestLedger &&
          (index === 0 || e.ledger >= response.events[index - 1].ledger),
      ),
      'Non-monotonic RPC event page.',
    );
    const full = response.events.length === EVENT_PAGE_SIZE;
    check(
      !full || response.cursor !== saved?.cursor,
      'RPC event cursor did not advance.',
    );
    // A short/empty page ends only the scanned window, NOT necessarily the
    // provider tip. Cursor mode has the same 10,000-ledger server-side limit.
    const scannedThrough = Math.min(
      response.latestLedger,
      saved?.cursor ? start + EVENT_LEDGER_SCAN_LIMIT - 1 : endLedger - 1,
    );
    const next = {
      vault,
      lastLedger: String(
        full
          ? response.events[response.events.length - 1].ledger
          : scannedThrough,
      ),
      cursor: full ? response.cursor : null,
    };
    const events = response.events
      .map((e) => decode(vault, e, observe))
      .filter((e): e is Partial<VaultEvent> => e !== null);
    await store.ingest(next, events);
    saved = next as typeof saved;
    if (!full && scannedThrough >= response.latestLedger) return true;
  }
  return false;
}

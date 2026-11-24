import type { rpc } from '@stellar/stellar-sdk';

import { check } from '@/libs/soroban/testnet-safety';

import type { KeeperChain } from './keeper-chain';
import { KeeperDispatcher, type KeeperLog } from './keeper-dispatcher';
import { ingestEvents } from './keeper-ingester';
import { planKeeper } from './keeper-planner';
import type { KeeperStore } from './keeper-store';
import type { KeeperConfig } from './keeper.config';
import { KeeperEventType, SwapStatus, type VaultEvent } from './keeper.entity';

/** Called only while the signer advisory lock is held. */
export async function keeperTick(
  config: KeeperConfig,
  chain: KeeperChain,
  store: KeeperStore,
  log: KeeperLog,
): Promise<void> {
  if (!config.enabled || config.mode !== 'execute') return;
  const m = chain.manifest;
  const dispatcher = new KeeperDispatcher(chain, store, config, log);
  await chain.verify();
  for (const intent of await store.intents(m.keeper, [SwapStatus.SUBMITTED])) {
    check(
      intent.vault === m.contracts.vault,
      'Signer has an unresolved intent for a different vault.',
    );
    await dispatcher.reconcile(intent);
  }
  const caughtUp = await ingestEvents(
    chain.server,
    store,
    m.contracts.vault,
    config.startLedger!,
  );
  if (!caughtUp) return;
  // Terminal failures require an operator decision, not new IDs on the next tick.
  if (
    (
      await store.intents(m.keeper, [
        SwapStatus.SUBMITTED,
        SwapStatus.FAILED,
        SwapStatus.EXPIRED,
      ])
    ).length
  )
    return;
  if (!(await dispatchPlanned(store, dispatcher, m.keeper))) return;
  for (let count = 0; count < 20; count++) {
    const event = await store.pending(m.contracts.vault);
    if (!event) break;
    await planEvent(config, chain, store, event);
    if (!(await dispatchPlanned(store, dispatcher, m.keeper))) return;
  }
  if (await store.pending(m.contracts.vault)) return;
  const latest = await store.latestTrigger(m.contracts.vault);
  // One stable reserve check per investor event. No per-ledger IDs/churn/retries.
  const eventId = `reserve:${latest?.eventId ?? `${m.contracts.vault}:${m.executionStartLedger}`}`;
  if (await store.event(eventId)) return;
  const basket = await chain.snapshot();
  const event = {
    eventId,
    vault: m.contracts.vault,
    type: KeeperEventType.RESERVE_CHECK,
    ledger: latest?.ledger ?? String(m.executionStartLedger),
    txHash: null,
    payload: {
      mockPrices: `${chain.priceSource ?? 'fixed'} anchored; not authenticated`,
    },
  };
  const legs = planKeeper({ ...planningInput(config, chain, event), basket });
  // Do not consume the reserve check while healthy; it may be needed later.
  if (!legs.length) return;
  await store.plan(event, m.keeper, legs);
  await dispatchPlanned(store, dispatcher, m.keeper);
}
/** Ingest-only tick: no signing key, snapshot, planning or dispatch. */
export async function observeTick(
  config: KeeperConfig,
  server: Pick<rpc.Server, 'getEvents' | 'getHealth'>,
  store: Pick<KeeperStore, 'cursor' | 'ingest'>,
): Promise<boolean> {
  check(
    config.enabled &&
      config.mode === 'observe' &&
      !config.secretKey &&
      config.manifest !== undefined &&
      config.startLedger !== undefined,
    'Keeper observer is disabled or misconfigured.',
  );
  return ingestEvents(
    server,
    store,
    config.manifest.contracts.vault,
    config.startLedger,
    undefined,
    true,
  );
}
function planningInput(
  config: KeeperConfig,
  chain: KeeperChain,
  event: Pick<VaultEvent, 'eventId' | 'type'>,
) {
  return {
    vault: chain.manifest.contracts.vault,
    usdc: chain.manifest.contracts.usdc,
    eventId: event.eventId,
    eventType: event.type,
    minLeg: BigInt(config.minLeg),
    lowWatermarkBps: config.lowWatermarkBps,
  };
}
async function planEvent(
  config: KeeperConfig,
  chain: KeeperChain,
  store: KeeperStore,
  event: VaultEvent,
): Promise<void> {
  const basket = await chain.snapshot();
  const legs = planKeeper({ ...planningInput(config, chain, event), basket });
  await store.plan(event, chain.manifest.keeper, legs);
}
async function dispatchPlanned(
  store: KeeperStore,
  dispatcher: KeeperDispatcher,
  signer: string,
): Promise<boolean> {
  for (const intent of await store.intents(signer, [SwapStatus.PLANNED])) {
    await dispatcher.dispatch(intent);
    if (
      intent.status !== SwapStatus.CONFIRMED &&
      !(intent.status === SwapStatus.CANCELLED && intent.txHash === null)
    )
      return false;
  }
  return true;
}

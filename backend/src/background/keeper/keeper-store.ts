import { createHash } from 'node:crypto';

import { DataSource, EntityManager, In, type QueryRunner } from 'typeorm';

import { check } from '@/libs/soroban/testnet-safety';

import type { PlannedLeg } from './keeper-planner';
import {
  KeeperCursor,
  KeeperEventType,
  SwapIntent,
  SwapStatus,
  VaultEvent,
} from './keeper.entity';

const audit = { createdBy: 'keeper', updatedBy: 'keeper' };
export class KeeperStore {
  constructor(readonly runner: QueryRunner) {}
  get manager(): EntityManager {
    return this.runner.manager;
  }

  async transaction<T>(work: () => Promise<T>): Promise<T> {
    await this.runner.startTransaction();
    try {
      const value = await work();
      await this.runner.commitTransaction();
      return value;
    } catch (error) {
      await this.runner.rollbackTransaction();
      throw error;
    }
  }
  async cursor(vault: string): Promise<KeeperCursor | null> {
    return this.manager.findOneBy(KeeperCursor, { vault });
  }
  async ingest(
    cursor: Pick<KeeperCursor, 'vault' | 'lastLedger' | 'cursor'>,
    events: Partial<VaultEvent>[],
  ): Promise<void> {
    await this.transaction(async () => {
      if (events.length)
        await this.manager
          .createQueryBuilder()
          .insert()
          .into(VaultEvent)
          .values(events.map((e) => ({ ...audit, ...e })))
          .orIgnore()
          .execute();
      await this.manager.save(KeeperCursor, { ...audit, ...cursor });
    });
  }
  async pending(vault: string): Promise<VaultEvent | null> {
    return this.manager.findOne(VaultEvent, {
      where: { vault, processed: false },
      order: { ledger: 'ASC', eventId: 'ASC' },
    });
  }
  async latestTrigger(vault: string): Promise<VaultEvent | null> {
    return this.manager.findOne(VaultEvent, {
      where: {
        vault,
        type: In([
          KeeperEventType.DEPOSIT,
          KeeperEventType.REDEEM,
          KeeperEventType.REDEEM_IN_KIND,
        ]),
      },
      order: { ledger: 'DESC', eventId: 'DESC' },
    });
  }
  async event(eventId: string): Promise<VaultEvent | null> {
    return this.manager.findOneBy(VaultEvent, { eventId });
  }
  async intents(signer: string, statuses: SwapStatus[]): Promise<SwapIntent[]> {
    return this.manager.find(SwapIntent, {
      where: { signer, status: In(statuses) },
      order: { createdAt: 'ASC', legIndex: 'ASC', intentId: 'ASC' },
    });
  }
  /** Trigger marker and every PLANNED leg commit together before any simulation/signature. */
  async plan(
    event: Partial<VaultEvent> & { eventId: string; vault: string },
    signer: string,
    legs: PlannedLeg[],
  ): Promise<void> {
    await this.transaction(async () => {
      if (legs.length) {
        await this.manager.insert(
          SwapIntent,
          legs.map((leg) => ({
            ...audit,
            ...leg,
            vault: event.vault,
            signer,
            triggerEvent: event.eventId,
            status: SwapStatus.PLANNED,
          })),
        );
      }
      await this.manager.save(VaultEvent, {
        ...audit,
        ...event,
        processed: true,
      });
    });
  }
  async update(intent: SwapIntent, patch: Partial<SwapIntent>): Promise<void> {
    const result = await this.manager.update(
      SwapIntent,
      { intentId: intent.intentId, status: intent.status },
      { ...patch, updatedBy: 'keeper' },
    );
    check(
      result.affected === 1,
      'Keeper intent changed concurrently; manual reconciliation required.',
    );
    Object.assign(intent, patch);
  }
  /** Round trip on the SAME connection that owns the advisory lock. No pool fallback. */
  async assertConnection(): Promise<void> {
    await this.runner.query('SELECT 1');
  }
}

/** Session lock spans RPC awaits and short DB transactions; released on connection/crash. */
export async function withKeeperLock(
  dataSource: DataSource,
  signer: string,
  work: (store: KeeperStore) => Promise<void>,
): Promise<boolean> {
  const runner = dataSource.createQueryRunner();
  const lock = createHash('sha256')
    .update(`unir:keeper:${signer}`)
    .digest()
    .readBigInt64BE()
    .toString();
  let acquired = false;
  try {
    await runner.connect();
    const rows = await runner.query(
      'SELECT pg_try_advisory_lock($1::bigint) AS locked',
      [lock],
    );
    acquired = rows[0]?.locked === true;
    if (!acquired) return false;
    await work(new KeeperStore(runner));
    return true;
  } finally {
    try {
      if (acquired)
        await runner.query('SELECT pg_advisory_unlock($1::bigint)', [lock]);
    } finally {
      await runner.release();
    }
  }
}

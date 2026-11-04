import { KeeperStore, withKeeperLock } from './keeper-store';
import {
  KeeperEventType,
  SwapIntent,
  SwapStatus,
  VaultEvent,
} from './keeper.entity';

describe('keeper database durability and replica/stall serialization', () => {
  it('serializes replicas and releases the dedicated connection on errors/restarts', async () => {
    let locked = false;
    const runners: any[] = [];
    const database = {
      createQueryRunner: () => {
        const runner = {
          connect: jest.fn(),
          release: jest.fn(),
          manager: {},
          query: jest.fn(async (sql: string) => {
            if (sql.includes('pg_try_advisory_lock')) {
              const acquired = !locked;
              if (acquired) locked = true;
              return [{ locked: acquired }];
            }
            if (sql.includes('pg_advisory_unlock')) locked = false;
            return [];
          }),
        };
        runners.push(runner);
        return runner;
      },
    };
    const work = jest.fn();
    let unblock!: () => void;
    let started!: () => void;
    const entered = new Promise<void>((resolve) => (started = resolve));
    const wait = new Promise<void>((resolve) => (unblock = resolve));
    const first = withKeeperLock(database as any, 'same-signer', async () => {
      started();
      await wait;
    });
    await entered;
    expect(await withKeeperLock(database as any, 'same-signer', work)).toBe(
      false,
    );
    expect(work).not.toHaveBeenCalled();
    expect(runners[1].release).toHaveBeenCalled();
    unblock();
    expect(await first).toBe(true);
    await expect(
      withKeeperLock(database as any, 'same-signer', async () => {
        throw new Error('crash');
      }),
    ).rejects.toThrow('crash');
    expect(locked).toBe(false);
    expect(await withKeeperLock(database as any, 'same-signer', work)).toBe(
      true,
    );
    expect(work).toHaveBeenCalledTimes(1);
    expect(runners.every((r) => r.release.mock.calls.length === 1)).toBe(true);
  });
  it('commits PLANNED legs and processed trigger atomically, rolls back markers on crashes', async () => {
    const calls: string[] = [];
    const runner = {
      startTransaction: jest.fn(async () => {
        calls.push('begin');
      }),
      commitTransaction: jest.fn(async () => {
        calls.push('commit');
      }),
      rollbackTransaction: jest.fn(),
      manager: {
        insert: jest.fn(async () => {
          calls.push('legs');
        }),
        save: jest.fn(async () => {
          calls.push('marker');
        }),
      },
    };
    const store = new KeeperStore(runner as any);
    const event = {
      eventId: 'event',
      vault: 'vault',
      type: KeeperEventType.DEPOSIT,
    };
    const leg = { intentId: 'id' } as any;
    await store.plan(event, 'signer', [leg]);
    expect(calls).toEqual(['begin', 'legs', 'marker', 'commit']);
    expect(runner.manager.insert).toHaveBeenCalledWith(SwapIntent, [
      expect.objectContaining({
        status: SwapStatus.PLANNED,
        triggerEvent: 'event',
      }),
    ]);
    expect(runner.manager.save).toHaveBeenCalledWith(
      VaultEvent,
      expect.objectContaining({ processed: true }),
    );
    runner.manager.save.mockRejectedValueOnce(
      new Error('crash before marker commit'),
    );
    await expect(store.plan(event, 'signer', [leg])).rejects.toThrow('crash');
    expect(runner.rollbackTransaction).toHaveBeenCalled();
    expect(runner.commitTransaction).toHaveBeenCalledTimes(1);
  });
  it('does not update a stale status and never moves an in-memory intent before durable update', async () => {
    const runner = {
      manager: { update: jest.fn().mockResolvedValue({ affected: 0 }) },
    };
    const store = new KeeperStore(runner as any);
    const intent = { intentId: 'id', status: SwapStatus.PLANNED } as SwapIntent;
    await expect(
      store.update(intent, { status: SwapStatus.SUBMITTED }),
    ).rejects.toThrow('concurrently');
    expect(intent.status).toBe(SwapStatus.PLANNED);
  });
});

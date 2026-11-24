import { Contract, nativeToScVal, type rpc } from '@stellar/stellar-sdk';

import { EVENT_PAGE_SIZE, ingestEvents } from './keeper-ingester';
import { KeeperStore } from './keeper-store';
import { contractId } from './keeper-test-fixtures';
import { KeeperCursor, VaultEvent } from './keeper.entity';

const vault = contractId(1);
function event(id: string, successful = true): rpc.Api.EventResponse {
  return {
    id,
    type: 'contract',
    ledger: 100,
    ledgerClosedAt: '',
    transactionIndex: 1,
    operationIndex: 1,
    contractId: new Contract(vault),
    txHash: 'a'.repeat(64),
    inSuccessfulContractCall: successful,
    topic: [nativeToScVal('deposit', { type: 'symbol' })],
    value: nativeToScVal(10000000n, { type: 'i128' }),
  };
}
function setup() {
  let cursor: KeeperCursor | null = null;
  const events = new Map<string, Partial<VaultEvent>>();
  const store = {
    cursor: jest.fn(async () => cursor),
    ingest: jest.fn(async (next, page) => {
      for (const e of page) events.set(e.eventId, e);
      cursor = next;
    }),
  };
  const server = {
    getHealth: jest
      .fn()
      .mockResolvedValue({ oldestLedger: 90, latestLedger: 101 }),
    getEvents: jest.fn(),
  };
  const page = (items: rpc.Api.EventResponse[], next = 'cursor') => ({
    events: items,
    cursor: next,
    oldestLedger: 90,
    latestLedger: 101,
  });
  return { store, server, events, page, saved: () => cursor };
}
describe('durable paginated RPC events', () => {
  it('observe mode stores events as processed so they are never planned here', async () => {
    const s = setup();
    s.server.getEvents.mockResolvedValueOnce(s.page([event('1')]));
    expect(
      await ingestEvents(s.server as any, s.store, vault, 100, 20, true),
    ).toBe(true);
    expect([...s.events.values()]).toEqual([
      expect.objectContaining({ type: 1, processed: true }),
    ]);
  });
  it('uses full-page cursor, includes duplicate replay safely, ignores failed calls, then advances an empty page', async () => {
    const s = setup();
    const full = Array.from({ length: EVENT_PAGE_SIZE }, (_, i) =>
      event(String(i), i !== 2),
    );
    full[1] = full[0];
    s.server.getEvents
      .mockResolvedValueOnce(s.page(full, 'page-one'))
      .mockResolvedValueOnce(s.page([], 'end'));
    expect(await ingestEvents(s.server as any, s.store, vault, 100)).toBe(true);
    expect(s.server.getEvents.mock.calls[1][0]).toMatchObject({
      cursor: 'page-one',
    });
    expect(s.server.getEvents.mock.calls[1][0]).not.toHaveProperty(
      'startLedger',
    );
    expect(s.events.size).toBe(EVENT_PAGE_SIZE - 2);
    expect([...s.events.values()][0].payload).toMatchObject({
      data: '10000000',
    });
    expect(s.saved()).toMatchObject({ lastLedger: '101', cursor: null });
    expect(s.store.ingest).toHaveBeenCalledTimes(2);
  });
  it('persists partial progress at the page budget and resumes it after restart', async () => {
    const s = setup();
    s.server.getEvents.mockResolvedValueOnce(
      s.page(
        Array.from({ length: EVENT_PAGE_SIZE }, (_, i) => event(String(i))),
        'page-one',
      ),
    );
    expect(await ingestEvents(s.server as any, s.store, vault, 100, 1)).toBe(
      false,
    );
    expect(s.saved()).toMatchObject({ lastLedger: '100', cursor: 'page-one' });
    s.server.getEvents.mockResolvedValueOnce(s.page([]));
    expect(await ingestEvents(s.server as any, s.store, vault, 100)).toBe(true);
    expect(s.server.getEvents.mock.calls[1][0].cursor).toBe('page-one');
  });
  it('does not skip sparse history beyond the RPC 10,000-ledger scan window', async () => {
    const s = setup();
    s.server.getHealth.mockResolvedValue({
      oldestLedger: 90,
      latestLedger: 20050,
    });
    const page = (events: rpc.Api.EventResponse[], cursor: string) => ({
      ...s.page(events, cursor),
      latestLedger: 20050,
    });
    s.server.getEvents.mockResolvedValueOnce(page([], 'end-window-one'));
    expect(await ingestEvents(s.server as any, s.store, vault, 100, 1)).toBe(
      false,
    );
    expect(s.saved()).toMatchObject({ lastLedger: '10099', cursor: null });
    expect(s.server.getEvents.mock.calls[0][0]).toMatchObject({
      startLedger: 100,
      endLedger: 10100,
    });
    s.server.getEvents.mockResolvedValueOnce(
      page([{ ...event('late-deposit'), ledger: 15000 }], 'end'),
    );
    expect(await ingestEvents(s.server as any, s.store, vault, 100)).toBe(true);
    expect(s.server.getEvents.mock.calls[1][0]).toMatchObject({
      startLedger: 10100,
      endLedger: 20051,
    });
    expect(s.events.has(`${vault}:late-deposit`)).toBe(true);
    expect(s.saved()).toMatchObject({ lastLedger: '20050', cursor: null });
  });
  it('continues a short cursor-page at its window boundary, not the provider tip', async () => {
    const s = setup();
    s.server.getHealth.mockResolvedValue({
      oldestLedger: 90,
      latestLedger: 20050,
    });
    s.server.getEvents
      .mockResolvedValueOnce({
        ...s.page(
          Array.from({ length: EVENT_PAGE_SIZE }, (_, i) => event(String(i))),
          'full',
        ),
        latestLedger: 20050,
      })
      .mockResolvedValueOnce({
        ...s.page([], 'end-window'),
        latestLedger: 20050,
      });
    expect(await ingestEvents(s.server as any, s.store, vault, 100, 2)).toBe(
      false,
    );
    expect(s.saved()).toMatchObject({ lastLedger: '10099', cursor: null });
    expect(s.server.getEvents.mock.calls[1][0]).toMatchObject({
      cursor: 'full',
    });
  });
  it('never skips unavailable history or advances on RPC errors', async () => {
    const s = setup();
    await expect(
      ingestEvents(s.server as any, s.store, vault, 1),
    ).rejects.toThrow('history gap');
    expect(s.server.getEvents).not.toHaveBeenCalled();
    s.server.getEvents.mockRejectedValue(new Error('transport'));
    await expect(
      ingestEvents(s.server as any, s.store, vault, 100),
    ).rejects.toThrow();
    expect(s.saved()).toBeNull();
    s.server.getEvents.mockResolvedValue(s.page([]));
    s.server.getEvents.mockResolvedValueOnce({
      ...s.page([]),
      oldestLedger: 101,
    });
    await expect(
      ingestEvents(s.server as any, s.store, vault, 100),
    ).rejects.toThrow('retention');
  });
  it('inserts with dedupe and commits the cursor in the same transaction; rolls back either failure', async () => {
    const builder = {
      insert: jest.fn().mockReturnThis(),
      into: jest.fn().mockReturnThis(),
      values: jest.fn().mockReturnThis(),
      orIgnore: jest.fn().mockReturnThis(),
      execute: jest.fn().mockResolvedValue({}),
    };
    const runner = {
      startTransaction: jest.fn(),
      commitTransaction: jest.fn(),
      rollbackTransaction: jest.fn(),
      manager: { createQueryBuilder: () => builder, save: jest.fn() },
    };
    const store = new KeeperStore(runner as any);
    const cursor = { vault, lastLedger: '100', cursor: 'next' };
    await store.ingest(cursor, [{ eventId: 'one' }]);
    expect(builder.orIgnore).toHaveBeenCalled();
    expect(runner.manager.save).toHaveBeenCalledWith(
      KeeperCursor,
      expect.objectContaining(cursor),
    );
    expect(runner.commitTransaction).toHaveBeenCalledTimes(1);
    runner.manager.save.mockRejectedValueOnce(
      new Error('database unavailable'),
    );
    await expect(store.ingest(cursor, [{ eventId: 'two' }])).rejects.toThrow();
    expect(runner.rollbackTransaction).toHaveBeenCalledTimes(1);
    expect(runner.commitTransaction).toHaveBeenCalledTimes(1);
  });
});

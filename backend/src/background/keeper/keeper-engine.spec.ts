import { VaultSimulationError } from '@/libs/soroban/testnet-safety';

import type { KeeperChain } from './keeper-chain';
import { KeeperDispatcher } from './keeper-dispatcher';
import { keeperTick, observeTick } from './keeper-engine';
import { planKeeper, type Basket } from './keeper-planner';
import type { KeeperStore } from './keeper-store';
import { fixture } from './keeper-test-fixtures';
import {
  KeeperEventType,
  SwapIntent,
  SwapSide,
  SwapStatus,
  VaultEvent,
} from './keeper.entity';

function setup() {
  const f = fixture();
  const event = Object.assign(new VaultEvent(), {
    eventId: 'deposit',
    vault: f.intent.vault,
    type: KeeperEventType.DEPOSIT,
    ledger: '100',
    processed: false,
  });
  const events = [event];
  const rows: SwapIntent[] = [];
  const basket: Basket = {
    cash: 10000000n,
    nav: 10000000n,
    supply: 10000000n,
    reserveBps: 1000,
    slippageBps: 100,
    holdings: f.manifest.feeds
      .map((feed) => ({
        token: feed.token,
        weightBps: 2500,
        balance: 0n,
        price: 10_000_000n,
        exponent: -5,
        value: 0n,
      }))
      .sort((a, b) => a.token.localeCompare(b.token)),
  };
  const records = new Map<string, { amount_out: bigint }>();
  const prepared: SwapIntent[] = [];
  const sent: SwapIntent[] = [];
  const store = {
    cursor: jest.fn().mockResolvedValue({
      vault: f.intent.vault,
      lastLedger: '110',
      cursor: null,
    }),
    intents: jest.fn(async (_signer, statuses) =>
      rows.filter((r) => statuses.includes(r.status)),
    ),
    pending: jest.fn(async () => events.find((e) => !e.processed) ?? null),
    latestTrigger: jest.fn(async () =>
      events.filter((e) => e.type !== KeeperEventType.RESERVE_CHECK).at(-1),
    ),
    event: jest.fn(async (id) => events.find((e) => e.eventId === id) ?? null),
    transaction: jest.fn(async (work) => work()),
    assertConnection: jest.fn(),
    update: jest.fn(async (intent, patch) => {
      Object.assign(intent, patch);
    }),
    plan: jest.fn(async (e, signer, legs) => {
      rows.push(
        ...legs.map((l) => ({
          ...f.intent,
          ...l,
          signer,
          triggerEvent: e.eventId,
        })),
      );
      e.processed = true;
      if (!events.includes(e)) events.push(e);
    }),
  };
  const chain = {
    manifest: f.manifest,
    verify: jest.fn(),
    snapshot: jest.fn().mockResolvedValue(basket),
    record: jest.fn(async (id) => records.get(id) ?? null),
    prepare: jest.fn(async (intent: SwapIntent) => {
      if (
        intent.side === SwapSide.BUY &&
        BigInt(intent.amountIn) > basket.cash - basket.nav / 10n
      )
        throw new VaultSimulationError(24); // Model reserve enforcement before send.
      prepared.push(Object.assign(new SwapIntent(), intent));
      return {
        tx: { hash: () => Buffer.from(intent.intentId, 'hex') },
        submissionLedger: '110',
        validUntil: '200',
      };
    }),
    receiptMatches: jest.fn().mockReturnValue(true),
    server: {
      sendTransaction: jest.fn(async (tx) => {
        const hash = Buffer.from(tx.hash()).toString('hex');
        const intent = prepared.find((i) => i.intentId === hash)!;
        sent.push(Object.assign(new SwapIntent(), intent));
        const buy = intent.side === SwapSide.BUY;
        const amount = BigInt(intent.amountIn);
        const output = buy ? amount / 100n : amount * 100n;
        const holding = basket.holdings.find(
          (h) => h.token === (buy ? intent.tokenOut : intent.tokenIn),
        )!;
        holding.balance += buy ? output : -amount;
        holding.value = holding.balance * 100n;
        basket.cash += buy ? -amount : output;
        basket.nav =
          basket.cash + basket.holdings.reduce((sum, h) => sum + h.value, 0n);
        records.set(intent.intentId, { amount_out: output });
        return { hash, status: 'PENDING' };
      }),
      getTransaction: jest.fn(async (hash) => ({
        txHash: hash,
        status: 'SUCCESS',
        latestLedger: 110,
      })),
      getHealth: jest
        .fn()
        .mockResolvedValue({ oldestLedger: 90, latestLedger: 110 }),
    },
  };
  const run = () =>
    keeperTick(
      f.config,
      chain as unknown as KeeperChain,
      store as unknown as KeeperStore,
      jest.fn(),
    );
  const deposit = (id: string, amount: bigint) => {
    basket.cash += amount;
    basket.nav += amount;
    basket.supply += amount;
    const next = Object.assign(new VaultEvent(), {
      eventId: id,
      vault: f.intent.vault,
      type: KeeperEventType.DEPOSIT,
      ledger: '110',
      processed: false,
    });
    events.push(next);
    return next;
  };
  return {
    ...f,
    basket,
    event,
    events,
    rows,
    store,
    chain,
    run,
    sent,
    deposit,
  };
}
afterEach(() => jest.restoreAllMocks());
describe('keeper restart orchestration', () => {
  it('finishes an active four-leg sell refill above the low watermark to the full reserve target', async () => {
    const s = setup();
    await s.run();
    expect(s.sent.filter((i) => i.side === SwapSide.BUY)).toHaveLength(4);
    s.basket.cash -= 900000n;
    s.basket.nav -= 900000n;
    s.basket.supply -= 900000n;
    s.events.push(
      Object.assign(new VaultEvent(), {
        eventId: 'redeem-refill',
        vault: s.intent.vault,
        type: KeeperEventType.REDEEM,
        ledger: '110',
        processed: false,
      }),
    );
    await s.run();
    expect(s.sent.filter((i) => i.side === SwapSide.SELL)).toHaveLength(4);
    expect(s.basket.cash).toBeGreaterThanOrEqual(s.basket.nav / 10n);
    expect(s.rows.every((i) => i.status === SwapStatus.CONFIRMED)).toBe(true);
  });
  it('resumes persisted PLANNED legs after crash without planning new IDs', async () => {
    const s = setup();
    const dispatch = jest
      .spyOn(KeeperDispatcher.prototype, 'dispatch')
      .mockRejectedValueOnce(new Error('crash after planning commit'));
    await expect(s.run()).rejects.toThrow('crash');
    expect(s.event.processed).toBe(true);
    expect(s.rows).toHaveLength(4);
    const ids = s.rows.map((i) => i.intentId);
    dispatch.mockImplementation(async (i) => {
      i.status = SwapStatus.CONFIRMED;
    });
    await s.run();
    expect(s.rows.map((i) => i.intentId)).toEqual(ids);
    expect(s.store.plan).toHaveBeenCalledTimes(1);
    expect(s.rows.every((i) => i.status === SwapStatus.CONFIRMED)).toBe(true);
  });
  it.each([SwapStatus.SUBMITTED, SwapStatus.FAILED, SwapStatus.EXPIRED])(
    'blocks all planning/dispatch with unresolved or manual status %s',
    async (status) => {
      const s = setup();
      s.rows.push(Object.assign(s.intent, { status }));
      const reconcile = jest
        .spyOn(KeeperDispatcher.prototype, 'reconcile')
        .mockResolvedValue();
      const dispatch = jest
        .spyOn(KeeperDispatcher.prototype, 'dispatch')
        .mockResolvedValue();
      await s.run();
      expect(reconcile).toHaveBeenCalledTimes(
        status === SwapStatus.SUBMITTED ? 1 : 0,
      );
      expect(dispatch).not.toHaveBeenCalled();
      expect(s.store.plan).not.toHaveBeenCalled();
    },
  );
  it('replans remaining unsent buys after a .225 buy and .1 redeem without breaching reserve or stalling the signer', async () => {
    const s = setup();
    const send = s.chain.server.sendTransaction.getMockImplementation()!;
    const redeem = Object.assign(new VaultEvent(), {
      eventId: 'redeem:next',
      vault: s.intent.vault,
      type: KeeperEventType.REDEEM,
      ledger: '110',
      processed: false,
    });
    s.chain.server.sendTransaction.mockImplementationOnce(async (tx) => {
      const result = await send(tx);
      expect(s.sent[0].amountIn).toBe('2250000');
      s.basket.cash -= 1000000n;
      s.basket.nav -= 1000000n;
      s.basket.supply -= 1000000n;
      s.events.push(redeem);
      // Next leg's transport fails before a journal, leaving a realistic restart.
      s.chain.prepare.mockRejectedValueOnce(new Error('PRIVATE RPC timeout'));
      return result;
    });
    await s.run();
    expect(s.sent).toHaveLength(1);
    expect(s.rows.map((i) => i.status)).toEqual([
      SwapStatus.CONFIRMED,
      SwapStatus.PLANNED,
      SwapStatus.PLANNED,
      SwapStatus.PLANNED,
    ]);
    const firstConfirmed = { ...s.rows[0] };
    const ids = s.rows.map((i) => i.intentId);
    s.chain.server.sendTransaction.mockImplementation(async (tx) => {
      const result = await send(tx);
      expect(s.basket.cash).toBeGreaterThanOrEqual(s.basket.nav / 10n);
      return result;
    });
    await s.run();
    expect(s.rows.map((i) => i.intentId)).toEqual(ids);
    expect(s.rows.every((i) => i.status === SwapStatus.CONFIRMED)).toBe(true);
    expect(s.rows[0]).toEqual(firstConfirmed);
    expect(s.sent.slice(1).every((i) => BigInt(i.amountIn) < 2250000n)).toBe(
      true,
    );
    expect(s.sent[1].amountIn).toBe('1950000');
    expect(redeem.processed).toBe(true);
    expect(s.basket.cash).toBeGreaterThanOrEqual(s.basket.nav / 10n);
    const next = s.deposit('deposit:next', 1000000n);
    await s.run();
    expect(next.processed).toBe(true);
    expect(s.sent.some((i) => i.triggerEvent === next.eventId)).toBe(true);
    expect(s.rows.some((i) => i.status === SwapStatus.FAILED)).toBe(false);
    const count = s.sent.length;
    await s.run();
    expect(s.sent).toHaveLength(count);
  });
  it('does not mutate or recreate a confirmed leg when a newer deposit makes it underweight again', async () => {
    const s = setup();
    const send = s.chain.server.sendTransaction.getMockImplementation()!;
    s.chain.server.sendTransaction.mockImplementationOnce(async (tx) => {
      const result = await send(tx);
      // Confirm the first leg, but pause the next one before hash journaling.
      s.chain.prepare.mockRejectedValueOnce(new Error('transient'));
      return result;
    });
    await s.run();
    const confirmed = { ...s.rows[0] };
    expect(confirmed.status).toBe(SwapStatus.CONFIRMED);
    const next = s.deposit('intervening-deposit', 10000000n);
    await s.run();
    expect(s.rows[0]).toEqual(confirmed);
    expect(
      s.sent.filter((i) => i.intentId === confirmed.intentId),
    ).toHaveLength(1);
    expect(
      s.rows.filter((i) => i.triggerEvent === s.event.eventId),
    ).toHaveLength(4);
    expect(
      s.sent.some(
        (i) =>
          i.triggerEvent === next.eventId && i.tokenOut === confirmed.tokenOut,
      ),
    ).toBe(true);
  });
  it('continues past terminal no-execution cancellations and processes a later deposit without reviving cancelled IDs', async () => {
    const s = setup();
    s.chain.record.mockRejectedValueOnce(new Error('PRIVATE transient'));
    await s.run();
    expect(s.rows).toHaveLength(4);
    expect(s.sent).toHaveLength(0);
    const ids = s.rows.map((i) => i.intentId);
    s.basket.cash = s.basket.nav = s.basket.supply = 0n;
    await s.run();
    expect(
      s.rows.every(
        (i) => i.status === SwapStatus.CANCELLED && i.txHash === null,
      ),
    ).toBe(true);
    expect(s.chain.prepare).not.toHaveBeenCalled();
    expect(s.sent).toHaveLength(0);
    const next = s.deposit('new-deposit', 10000000n);
    await s.run();
    expect(next.processed).toBe(true);
    expect(s.rows.slice(0, 4).map((i) => i.intentId)).toEqual(ids);
    expect(
      s.rows.slice(0, 4).every((i) => i.status === SwapStatus.CANCELLED),
    ).toBe(true);
    expect(s.sent).toHaveLength(4);
    expect(
      s.sent.every(
        (i) => i.triggerEvent === next.eventId && !ids.includes(i.intentId),
      ),
    ).toBe(true);
  });
  it.each(['record', 'prepare'] as const)(
    'stops the tick on transient %s failure with zero sends, then retries the same unsent ID',
    async (method) => {
      const s = setup();
      s.chain[method].mockRejectedValueOnce(new Error('PRIVATE credentials'));
      await s.run();
      expect(s.sent).toHaveLength(0);
      expect(s.rows).toHaveLength(4);
      expect(
        s.rows.every(
          (i) => i.status === SwapStatus.PLANNED && i.txHash === null,
        ),
      ).toBe(true);
      expect(s.rows[0].error).toContain('unsent intent retained');
      expect(s.rows[0].error).not.toContain('PRIVATE');
      expect(s.chain[method]).toHaveBeenCalledTimes(1);
      const ids = s.rows.map((i) => i.intentId);
      await s.run();
      expect(s.rows.map((i) => i.intentId)).toEqual(ids);
      expect(s.sent.map((i) => i.intentId)).toEqual(ids);
      expect(s.store.plan).toHaveBeenCalledTimes(1);
      expect(s.rows.every((i) => i.status === SwapStatus.CONFIRMED)).toBe(true);
    },
  );
  it('matches IDs, not shifted leg indexes, when an originally skipped dust leg grows after a newer deposit', async () => {
    const s = setup();
    // Original first-token deficit is .005, below the .01 minimum; other legs remain.
    const skipped = s.basket.holdings[0];
    skipped.balance = 22000n;
    skipped.value = 2200000n;
    s.basket.cash = 7800000n;
    s.chain.record.mockRejectedValueOnce(new Error('transient'));
    await s.run();
    expect(s.rows).toHaveLength(3);
    expect(s.rows.some((i) => i.tokenOut === skipped.token)).toBe(false);
    const oldRows = s.rows.map((i) => ({ ...i }));
    const next = s.deposit('newer-deposit', 10000000n);
    const recomputed = planKeeper({
      vault: s.intent.vault,
      usdc: s.manifest.contracts.usdc,
      eventId: s.event.eventId,
      eventType: KeeperEventType.DEPOSIT,
      minLeg: BigInt(s.config.minLeg),
      lowWatermarkBps: s.config.lowWatermarkBps,
      basket: s.basket,
    });
    expect(recomputed).toHaveLength(4);
    expect(
      recomputed.find((i) => i.intentId === oldRows[0].intentId)?.legIndex,
    ).toBe(1);
    await s.run();
    expect(s.rows.slice(0, 3).map((i) => [i.intentId, i.legIndex])).toEqual(
      oldRows.map((i) => [i.intentId, i.legIndex]),
    );
    expect(
      s.rows.filter((i) => i.triggerEvent === s.event.eventId),
    ).toHaveLength(3);
    expect(
      s.sent.find((i) => i.intentId === oldRows[0].intentId)?.amountIn,
    ).toBe(recomputed[1].amountIn);
    expect(
      s.sent.some(
        (i) => i.triggerEvent === next.eventId && i.tokenOut === skipped.token,
      ),
    ).toBe(true);
    expect(s.rows.every((i) => i.status !== SwapStatus.FAILED)).toBe(true);
    const count = s.sent.length;
    await s.run();
    expect(s.sent).toHaveLength(count);
  });
  it('revalidates an auto reserve-check using its persisted original trigger and cancels stale sells after a deposit', async () => {
    const s = setup();
    s.event.processed = true;
    s.basket.cash = 100000n;
    s.basket.nav = 10100000n;
    for (const h of s.basket.holdings) {
      h.balance = 25000n;
      h.value = 2500000n;
    }
    s.chain.record.mockRejectedValueOnce(new Error('transient'));
    await s.run();
    const reserveId = `reserve:${s.event.eventId}`;
    const reserve = s.events.find((e) => e.eventId === reserveId);
    expect(reserve).toMatchObject({
      type: KeeperEventType.RESERVE_CHECK,
      processed: true,
    });
    expect(s.rows).toHaveLength(4);
    expect(s.sent).toHaveLength(0);
    const next = s.deposit('reserve-restored-deposit', 2000000n);
    await s.run();
    const original = s.rows.filter((i) => i.triggerEvent === reserveId);
    expect(
      original.every(
        (i) => i.status === SwapStatus.CANCELLED && i.txHash === null,
      ),
    ).toBe(true);
    expect(s.store.event).toHaveBeenCalledWith(reserveId);
    expect(next.processed).toBe(true);
    expect(s.sent.every((i) => i.triggerEvent === next.eventId)).toBe(true);
  });
  it('does not touch RPC/database when disabled and stops at history gaps', async () => {
    const s = setup();
    s.config.enabled = false;
    await s.run();
    expect(s.chain.verify).not.toHaveBeenCalled();
    s.config.enabled = true;
    s.chain.server.getHealth.mockResolvedValue({
      oldestLedger: 120,
      latestLedger: 130,
    });
    await expect(s.run()).rejects.toThrow('history gap');
    expect(s.store.plan).not.toHaveBeenCalled();
  });
});

describe('observe mode', () => {
  it('keeperTick never touches the chain while observing', async () => {
    const s = setup();
    s.deposit('deposit:observe', 10_000_000n);
    await keeperTick(
      { ...s.config, mode: 'observe' },
      s.chain as unknown as KeeperChain,
      s.store as unknown as KeeperStore,
      jest.fn(),
    );
    expect(s.chain.verify).not.toHaveBeenCalled();
    expect(s.sent).toHaveLength(0);
  });
  it('observeTick ingests only and refuses a config carrying a signing key', async () => {
    const f = fixture();
    const observer = {
      ...f.config,
      mode: 'observe' as const,
      secretKey: undefined,
    };
    const server = {
      getHealth: jest
        .fn()
        .mockResolvedValue({ oldestLedger: 90, latestLedger: 99 }),
      getEvents: jest.fn(),
    };
    const store = { cursor: jest.fn(async () => null), ingest: jest.fn() };
    // startLedger 100 > latestLedger 99: caught up without any RPC event read.
    await expect(observeTick(observer, server, store)).resolves.toBe(true);
    expect(server.getEvents).not.toHaveBeenCalled();
    await expect(
      observeTick(
        { ...observer, secretKey: f.config.secretKey },
        server,
        store,
      ),
    ).rejects.toThrow('observer');
    await expect(observeTick(f.config, server, store)).rejects.toThrow(
      'observer',
    );
  });
});

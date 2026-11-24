import {
  Account,
  Contract,
  Networks,
  TransactionBuilder,
} from '@stellar/stellar-sdk';

import {
  PublicError,
  VaultSimulationError,
} from '@/libs/soroban/testnet-safety';

import type { KeeperChain } from './keeper-chain';
import { KeeperDispatcher } from './keeper-dispatcher';
import { intentId, type Basket } from './keeper-planner';
import type { KeeperStore } from './keeper-store';
import { fixture } from './keeper-test-fixtures';
import { KeeperEventType, SwapStatus } from './keeper.entity';

function setup() {
  const f = fixture();
  f.intent.intentId = intentId(
    f.intent.vault,
    f.intent.triggerEvent,
    f.intent.side,
    f.intent.tokenOut,
  );
  const basket: Basket = {
    cash: 10000000n,
    nav: 10000000n,
    supply: 10000000n,
    reserveBps: 1000,
    slippageBps: 100,
    holdings: f.manifest.feeds.map((feed) => ({
      token: feed.token,
      weightBps: 2500,
      balance: 0n,
      price: 10_000_000n,
      exponent: -5,
      value: 0n,
    })),
  };
  const event = {
    eventId: f.intent.triggerEvent,
    vault: f.intent.vault,
    type: KeeperEventType.DEPOSIT,
    processed: true,
  };
  const tx = new TransactionBuilder(new Account(f.manifest.keeper, '1'), {
    fee: '100',
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(new Contract(f.intent.vault).call('execute_swap'))
    .setTimeout(120)
    .build();
  tx.sign(f.key);
  const hash = Buffer.from(tx.hash()).toString('hex');
  const calls: string[] = [];
  const store = {
    event: jest.fn().mockResolvedValue(event),
    intents: jest.fn().mockResolvedValue([]),
    assertConnection: jest.fn(),
    transaction: jest.fn(async (work) => {
      calls.push('begin');
      await work();
      calls.push('commit');
    }),
    update: jest.fn(async (intent, patch) => {
      calls.push('persist');
      Object.assign(intent, patch);
    }),
  };
  const chain = {
    manifest: f.manifest,
    snapshot: jest.fn().mockResolvedValue(basket),
    record: jest.fn().mockResolvedValue(null),
    prepare: jest
      .fn()
      .mockResolvedValue({ tx, submissionLedger: '100', validUntil: '200' }),
    receiptMatches: jest.fn().mockReturnValue(true),
    server: {
      sendTransaction: jest.fn(async () => {
        calls.push('send');
        throw new Error('PRIVATE RPC CREDENTIAL');
      }),
      getTransaction: jest.fn().mockResolvedValue({
        status: 'NOT_FOUND',
        txHash: hash,
        oldestLedger: 90,
        latestLedger: 120,
        latestLedgerCloseTime: 200,
      }),
    },
  };
  const dispatcher = new KeeperDispatcher(
    chain as unknown as KeeperChain,
    store as unknown as KeeperStore,
    f.config,
  );
  const submitted = () =>
    Object.assign(f.intent, {
      status: SwapStatus.SUBMITTED,
      txHash: hash,
      validUntil: '200',
      submissionLedger: '100',
    });
  return {
    ...f,
    basket,
    event,
    tx,
    hash,
    calls,
    store,
    chain,
    dispatcher,
    submitted,
  };
}
describe('crash-safe dispatcher/reconciliation', () => {
  it('commits hash before send, masks post-send errors and never resubmits on restart', async () => {
    const s = setup();
    await s.dispatcher.dispatch(s.intent);
    expect(s.calls).toEqual(['begin', 'persist', 'commit', 'send', 'persist']);
    expect(s.intent.status).toBe(SwapStatus.SUBMITTED);
    expect(s.intent.error).not.toContain('PRIVATE');
    await s.dispatcher.reconcile(s.intent);
    await s.dispatcher.reconcile(s.intent);
    expect(s.chain.server.sendTransaction).toHaveBeenCalledTimes(1);
    expect(s.chain.prepare).toHaveBeenCalledTimes(1);
    expect(s.intent.status).toBe(SwapStatus.SUBMITTED);
  });
  it('does not send if hash persistence/commit fails or the lock connection is lost', async () => {
    const s = setup();
    s.store.transaction.mockRejectedValueOnce(new Error('crash before commit'));
    await expect(s.dispatcher.dispatch(s.intent)).rejects.toThrow('crash');
    expect(s.chain.server.sendTransaction).not.toHaveBeenCalled();
    s.store.assertConnection.mockRejectedValueOnce(
      new Error('connection lost'),
    );
    await expect(s.dispatcher.dispatch(s.intent)).rejects.toThrow(
      'connection lost',
    );
    expect(s.intent.status).toBe(SwapStatus.SUBMITTED);
    expect(s.chain.server.sendTransaction).not.toHaveBeenCalled();
    await s.dispatcher.reconcile(s.intent);
    expect(s.chain.server.sendTransaction).not.toHaveBeenCalled();
  });
  it('blocks another in-flight signer tx and terminal/manual intents', async () => {
    const s = setup();
    s.store.intents.mockResolvedValueOnce([s.intent]);
    await expect(s.dispatcher.dispatch(s.intent)).rejects.toThrow('unresolved');
    s.intent.status = SwapStatus.EXPIRED;
    await expect(s.dispatcher.dispatch(s.intent)).rejects.toThrow('PLANNED');
    expect(s.chain.prepare).not.toHaveBeenCalled();
  });
  it('expires only strictly after validUntil, inside retention and with a fresh absent receipt', async () => {
    const s = setup();
    s.submitted();
    await s.dispatcher.reconcile(s.intent);
    expect(s.intent.status).toBe(SwapStatus.SUBMITTED);
    expect(s.chain.record).not.toHaveBeenCalled();
    s.chain.server.getTransaction.mockResolvedValue({
      status: 'NOT_FOUND',
      txHash: s.hash,
      oldestLedger: 90,
      latestLedger: 120,
      latestLedgerCloseTime: 201,
    });
    await s.dispatcher.reconcile(s.intent);
    expect(s.chain.record).toHaveBeenCalledWith(s.intent.intentId, 120);
    expect(s.intent.status).toBe(SwapStatus.EXPIRED);
    expect(s.chain.server.sendTransaction).not.toHaveBeenCalled();
  });
  it('never expires pruned history, missing retention, restore errors, present records or transport errors', async () => {
    for (const mode of [
      'pruned',
      'no-retention',
      'restore',
      'present',
      'transport',
    ]) {
      const s = setup();
      s.submitted();
      s.chain.server.getTransaction.mockResolvedValue({
        status: 'NOT_FOUND',
        txHash: s.hash,
        oldestLedger:
          mode === 'pruned' ? 101 : mode === 'no-retention' ? undefined : 90,
        latestLedger: 120,
        latestLedgerCloseTime: 999999,
      });
      if (mode === 'restore')
        s.chain.record.mockRejectedValue(new Error('restore'));
      if (mode === 'present')
        s.chain.record.mockResolvedValue({ amount_out: 22500n });
      if (mode === 'transport')
        s.chain.server.getTransaction.mockRejectedValue(new Error('secret'));
      await s.dispatcher.reconcile(s.intent);
      expect(s.intent.status).toBe(SwapStatus.SUBMITTED);
      expect(s.chain.server.sendTransaction).not.toHaveBeenCalled();
    }
  });
  it('only confirms matching SUCCESS; fake success, missing records and wrong hash remain unresolved', async () => {
    const s = setup();
    s.submitted();
    s.chain.server.getTransaction.mockResolvedValue({
      status: 'SUCCESS',
      txHash: s.hash,
      latestLedger: 120,
    });
    await s.dispatcher.reconcile(s.intent);
    expect(s.intent.status).toBe(SwapStatus.SUBMITTED);
    s.chain.record.mockResolvedValue({ amount_out: 22500n });
    s.chain.receiptMatches.mockReturnValueOnce(false);
    await s.dispatcher.reconcile(s.intent);
    expect(s.intent.status).toBe(SwapStatus.SUBMITTED);
    s.chain.server.getTransaction.mockResolvedValueOnce({
      status: 'SUCCESS',
      txHash: 'f'.repeat(64),
    });
    await s.dispatcher.reconcile(s.intent);
    expect(s.intent.status).toBe(SwapStatus.SUBMITTED);
    await s.dispatcher.reconcile(s.intent);
    expect(s.intent.status).toBe(SwapStatus.CONFIRMED);
    expect(s.intent.amountOut).toBe('22500');
  });
  it.each([
    new PublicError('PRIVATE VALIDATION'),
    new VaultSimulationError(24),
  ])(
    'bounds definite pre-send failures to manual review without leaking messages: %s',
    async (error) => {
      const s = setup();
      s.chain.prepare.mockRejectedValueOnce(error);
      await s.dispatcher.dispatch(s.intent);
      expect(s.intent.status).toBe(SwapStatus.FAILED);
      expect(s.intent.error).not.toContain('PRIVATE');
      expect(s.chain.server.sendTransaction).not.toHaveBeenCalled();
    },
  );
  it.each(['record', 'snapshot', 'prepare'] as const)(
    'retains the same unsent intent on transient %s failure and may prepare next tick',
    async (method) => {
      const s = setup();
      const id = s.intent.intentId;
      s.chain[method].mockRejectedValueOnce(
        new Error('PRIVATE RPC CREDENTIAL'),
      );
      await s.dispatcher.dispatch(s.intent);
      expect(s.intent).toMatchObject({
        intentId: id,
        status: SwapStatus.PLANNED,
        txHash: null,
        submissionLedger: null,
        validUntil: null,
      });
      expect(s.intent.error).toContain('unsent intent retained');
      expect(s.intent.error).not.toContain('PRIVATE');
      expect(s.chain.server.sendTransaction).not.toHaveBeenCalled();
      expect(s.store.transaction).not.toHaveBeenCalled();
      expect(s.chain.prepare).toHaveBeenCalledTimes(
        method === 'prepare' ? 1 : 0,
      );
      await s.dispatcher.dispatch(s.intent);
      expect(s.intent.intentId).toBe(id);
      expect(s.intent.status).toBe(SwapStatus.SUBMITTED);
      expect(s.chain.prepare).toHaveBeenCalledTimes(
        method === 'prepare' ? 2 : 1,
      );
      expect(s.chain.server.sendTransaction).toHaveBeenCalledTimes(1);
      await expect(s.dispatcher.dispatch(s.intent)).rejects.toThrow(
        'unsent PLANNED',
      );
      expect(s.chain.server.sendTransaction).toHaveBeenCalledTimes(1);
    },
  );
  it('persists fresh amounts before prepare while preserving ID and journal position', async () => {
    const s = setup();
    s.basket.cash = s.basket.nav = 9000000n;
    s.intent.legIndex = 3; // Recomputed leg position is not its identity.
    const before = { ...s.intent };
    s.chain.prepare.mockImplementationOnce(async (intent) => {
      expect(intent).toMatchObject({
        intentId: before.intentId,
        legIndex: 3,
        amountIn: '2025000',
        minOut: '20047',
      });
      expect(s.store.update).toHaveBeenCalledWith(intent, {
        amountIn: '2025000',
        minOut: '20047',
      });
      return { tx: s.tx, submissionLedger: '100', validUntil: '200' };
    });
    await s.dispatcher.dispatch(s.intent);
    expect(s.store.event).toHaveBeenCalledWith(before.triggerEvent);
    expect(s.chain.prepare).toHaveBeenCalledTimes(1);
    expect(s.calls).toEqual([
      'persist',
      'begin',
      'persist',
      'commit',
      'send',
      'persist',
    ]);
  });
  it.each([
    KeeperEventType.REDEEM,
    KeeperEventType.REDEEM_IN_KIND,
    KeeperEventType.RESERVE_CHECK,
  ])(
    'honors original non-deposit trigger %s rather than starting a new buy',
    async (type) => {
      const s = setup();
      s.event.type = type;
      await s.dispatcher.dispatch(s.intent);
      expect(s.intent.status).toBe(SwapStatus.CANCELLED);
      expect(s.intent.txHash).toBeNull();
      expect(s.chain.prepare).not.toHaveBeenCalled();
      expect(s.chain.server.sendTransaction).not.toHaveBeenCalled();
    },
  );
  it.each(['zero-supply', 'dust'])(
    'cancels an unneeded %s leg without signing, sending or fabricating an ID',
    async (mode) => {
      const s = setup();
      const before = { ...s.intent };
      if (mode === 'zero-supply') s.basket.supply = 0n;
      else s.basket.cash = s.basket.nav = 400000n; // Each buy is below minLeg.
      await s.dispatcher.dispatch(s.intent);
      expect(s.intent).toEqual({ ...before, status: SwapStatus.CANCELLED });
      expect(s.chain.prepare).not.toHaveBeenCalled();
      expect(s.chain.server.sendTransaction).not.toHaveBeenCalled();
      await expect(s.dispatcher.dispatch(s.intent)).rejects.toThrow(
        'unsent PLANNED',
      );
    },
  );
  it('fails closed for a missing trigger or existing on-chain receipt, never cancelling it', async () => {
    for (const mode of ['missing', 'record']) {
      const s = setup();
      if (mode === 'missing') s.store.event.mockResolvedValueOnce(null);
      else s.chain.record.mockResolvedValueOnce({ amount_out: 22500n });
      await s.dispatcher.dispatch(s.intent);
      expect(s.intent.status).toBe(SwapStatus.FAILED);
      expect(s.chain.snapshot).not.toHaveBeenCalled();
      expect(s.chain.prepare).not.toHaveBeenCalled();
      expect(s.chain.server.sendTransaction).not.toHaveBeenCalled();
    }
  });
  it.each([
    SwapStatus.PLANNED,
    SwapStatus.SUBMITTED,
    SwapStatus.FAILED,
    SwapStatus.EXPIRED,
  ])(
    'never modifies, replans or resends a known hash in status %s',
    async (status) => {
      const s = setup();
      s.submitted();
      s.intent.status = status;
      const before = { ...s.intent };
      await expect(s.dispatcher.dispatch(s.intent)).rejects.toThrow(
        'unsent PLANNED',
      );
      expect(s.intent).toEqual(before);
      expect(s.store.update).not.toHaveBeenCalled();
      expect(s.store.event).not.toHaveBeenCalled();
      expect(s.chain.snapshot).not.toHaveBeenCalled();
      expect(s.chain.prepare).not.toHaveBeenCalled();
      expect(s.chain.server.sendTransaction).not.toHaveBeenCalled();
    },
  );
});

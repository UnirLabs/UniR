import { setTimeout as sleep } from 'node:timers/promises';

import {
  Networks,
  rpc,
  Transaction,
  TransactionBuilder,
} from '@stellar/stellar-sdk';

import {
  check,
  PublicError,
  VaultSimulationError,
} from '@/libs/soroban/testnet-safety';

import type { KeeperChain } from './keeper-chain';
import { planKeeper } from './keeper-planner';
import type { KeeperStore } from './keeper-store';
import type { KeeperConfig } from './keeper.config';
import {
  KeeperEventType,
  SwapIntent,
  SwapSide,
  SwapStatus,
} from './keeper.entity';

export type KeeperLog = (entry: {
  intentId: string;
  status: SwapStatus;
  txHash: string | null;
  url?: string;
}) => void;
export class KeeperDispatcher {
  constructor(
    private readonly chain: KeeperChain,
    private readonly store: KeeperStore,
    private readonly config: Pick<KeeperConfig, 'minLeg' | 'lowWatermarkBps'>,
    private readonly log: KeeperLog = () => undefined,
  ) {}

  private async unresolved(intent: SwapIntent, error: string): Promise<void> {
    await this.store.update(intent, { error });
  }
  async reconcile(intent: SwapIntent): Promise<void> {
    check(
      intent.status === SwapStatus.SUBMITTED &&
        intent.txHash &&
        intent.validUntil &&
        intent.submissionLedger,
      'Invalid submitted keeper journal.',
    );
    let result: rpc.Api.GetTransactionResponse;
    try {
      result = await this.chain.server.getTransaction(intent.txHash);
    } catch {
      return this.unresolved(
        intent,
        'RPC unavailable; outcome unresolved, never resubmit.',
      );
    }
    if (result.txHash !== intent.txHash)
      return this.unresolved(
        intent,
        'RPC receipt hash mismatch; manual review required.',
      );
    if (result.status === rpc.Api.GetTransactionStatus.FAILED) {
      try {
        const tx = TransactionBuilder.fromXDR(
          result.envelopeXdr,
          Networks.TESTNET,
        );
        check(
          tx instanceof Transaction &&
            Buffer.from(tx.hash()).toString('hex') === intent.txHash &&
            result.resultXdr.result.type !== 'txSuccess',
          'Invalid failure receipt.',
        );
      } catch {
        return this.unresolved(
          intent,
          'RPC failure receipt mismatch; manual review required.',
        );
      }
      await this.store.update(intent, {
        status: SwapStatus.FAILED,
        error: 'Confirmed transaction failure; manual review required.',
      });
      return;
    }
    if (result.status === rpc.Api.GetTransactionStatus.NOT_FOUND) {
      // Time bounds alone cannot disprove historical inclusion after RPC pruning.
      if (
        !Number.isSafeInteger(result.oldestLedger) ||
        result.oldestLedger <= 0 ||
        !Number.isSafeInteger(result.latestLedger) ||
        result.latestLedger < Number(intent.submissionLedger) ||
        Number(intent.submissionLedger) < result.oldestLedger
      )
        return this.unresolved(
          intent,
          'Hash outside provider retention; manual reconciliation required.',
        );
      if (
        !Number.isSafeInteger(result.latestLedgerCloseTime) ||
        result.latestLedgerCloseTime <= Number(intent.validUntil)
      )
        return this.unresolved(
          intent,
          'Awaiting transaction outcome; never resubmit.',
        );
    }
    let record;
    try {
      record = await this.chain.record(intent.intentId, result.latestLedger);
    } catch {
      return this.unresolved(
        intent,
        'Swap receipt unavailable/restoration required; unresolved.',
      );
    }
    if (result.status === rpc.Api.GetTransactionStatus.SUCCESS) {
      if (!record || !this.chain.receiptMatches(intent, result, record))
        return this.unresolved(
          intent,
          'SUCCESS receipt/intent mismatch; manual review required.',
        );
      await this.store.update(intent, {
        status: SwapStatus.CONFIRMED,
        amountOut: record.amount_out.toString(),
        error: null,
      });
      this.log({
        intentId: intent.intentId,
        status: intent.status,
        txHash: intent.txHash,
        url: `https://stellar.expert/explorer/testnet/tx/${intent.txHash}`,
      });
    } else if (
      result.status === rpc.Api.GetTransactionStatus.NOT_FOUND &&
      !record
    ) {
      await this.store.update(intent, {
        status: SwapStatus.EXPIRED,
        error:
          'Expired within RPC retention, receipt absent; manual retry only with same intent ID.',
      });
    } else {
      await this.unresolved(
        intent,
        'On-chain receipt exists without matching SUCCESS; manual reconciliation required.',
      );
    }
  }

  /** Reprice only this unsent ID; never recreate legs already confirmed or skipped. */
  private async revalidate(intent: SwapIntent): Promise<boolean> {
    const event = await this.store.event(intent.triggerEvent);
    check(
      event &&
        event.processed &&
        event.vault === intent.vault &&
        event.eventId === intent.triggerEvent &&
        intent.vault === this.chain.manifest.contracts.vault &&
        intent.signer === this.chain.manifest.keeper &&
        [
          KeeperEventType.DEPOSIT,
          KeeperEventType.REDEEM,
          KeeperEventType.REDEEM_IN_KIND,
          KeeperEventType.RESERVE_CHECK,
        ].includes(event.type),
      'Invalid original keeper trigger; manual review required.',
    );
    const legs = planKeeper({
      vault: intent.vault,
      usdc: this.chain.manifest.contracts.usdc,
      eventId: event.eventId,
      eventType: event.type,
      basket: await this.chain.snapshot(),
      minLeg: BigInt(this.config.minLeg),
      // Low watermark triggers a new refill. Once started, finish to the target
      // reserve, not merely back above the trigger (hysteresis).
      lowWatermarkBps:
        intent.side === SwapSide.SELL ? 10_000 : this.config.lowWatermarkBps,
    });
    const leg = legs.find(
      (candidate) => candidate.intentId === intent.intentId,
    );
    if (!leg) {
      await this.store.update(intent, {
        status: SwapStatus.CANCELLED,
        error: null,
      });
      return false;
    }
    check(
      leg.side === intent.side &&
        leg.tokenIn === intent.tokenIn &&
        leg.tokenOut === intent.tokenOut,
      'Replanned keeper intent identity mismatch.',
    );
    // legIndex may shift when a prior/minimum-size leg drops out. Keep its journal
    // position and identity; only fresh amounts may change before preparation.
    if (leg.amountIn !== intent.amountIn || leg.minOut !== intent.minOut)
      await this.store.update(intent, {
        amountIn: leg.amountIn,
        minOut: leg.minOut,
      });
    return true;
  }

  async dispatch(intent: SwapIntent): Promise<void> {
    check(
      intent.status === SwapStatus.PLANNED && intent.txHash === null,
      'Only unsent PLANNED intents can be dispatched.',
    );
    const inflight = await this.store.intents(intent.signer, [
      SwapStatus.SUBMITTED,
    ]);
    check(
      inflight.length === 0,
      'Signer already has an unresolved transaction.',
    );
    let prepared: Awaited<ReturnType<KeeperChain['prepare']>>;
    try {
      const record = await this.chain.record(intent.intentId);
      check(
        record === null,
        'PLANNED intent already has an on-chain record; manual reconciliation required.',
      );
      if (!(await this.revalidate(intent))) return;
      prepared = await this.chain.prepare(intent);
    } catch (error) {
      const definite = error instanceof PublicError;
      const message =
        error instanceof VaultSimulationError
          ? `Vault simulation error ${error.code}; manual review required.`
          : definite
            ? 'Pre-send validation failed; manual review required (details withheld).'
            : 'Pre-send RPC/transport unavailable; unsent intent retained for a later tick (details withheld).';
      await this.store.update(intent, {
        status: definite ? SwapStatus.FAILED : SwapStatus.PLANNED,
        error: message,
      });
      return;
    }
    // Commit hash BEFORE send. A crash even before send leaves an unresolved hash,
    // never an automatically replayable PLANNED transaction.
    await this.store.transaction(() =>
      this.store.update(intent, {
        status: SwapStatus.SUBMITTED,
        txHash: Buffer.from(prepared.tx.hash()).toString('hex'),
        validUntil: prepared.validUntil,
        submissionLedger: prepared.submissionLedger,
        error: null,
      }),
    );
    await this.store.assertConnection();
    this.log({
      intentId: intent.intentId,
      status: intent.status,
      txHash: intent.txHash,
    });
    try {
      const sent = await this.chain.server.sendTransaction(prepared.tx);
      if (sent.hash !== intent.txHash) {
        await this.unresolved(
          intent,
          'Send response hash mismatch; outcome unresolved.',
        );
        return;
      }
      // PENDING, DUPLICATE, TRY_AGAIN_LATER and ERROR are not confirmation.
    } catch {
      await this.unresolved(
        intent,
        'Send transport failure; hash journaled, never resubmit.',
      );
      return;
    }
    for (let poll = 0; poll < 3; poll++) {
      await this.reconcile(intent);
      if ((intent.status as SwapStatus) !== SwapStatus.SUBMITTED) break;
      if (poll < 2) await sleep(500);
    }
  }
}

import { Column, Entity, Index, PrimaryColumn } from 'typeorm';

import { AbstractEntity } from '@/database/entities/abstract.entity';

export enum KeeperEventType {
  DEPOSIT = 1,
  REDEEM = 2,
  REDEEM_IN_KIND = 3,
  SWAP_EXECUTED = 4,
  RESERVE_CHECK = 5,
}
export enum SwapSide {
  BUY = 1,
  SELL = 2,
}
export enum SwapStatus {
  PLANNED = 1,
  SUBMITTED = 2,
  CONFIRMED = 3,
  FAILED = 4,
  EXPIRED = 5,
  /** Unsent leg no longer needed after fresh planning; no transaction hash. */
  CANCELLED = 6,
}

@Entity('keeper_cursor')
export class KeeperCursor extends AbstractEntity {
  @PrimaryColumn({ type: 'varchar', length: 56 })
  vault: string;

  /** Last completely scanned ledger, or the ledger containing a partial page. */
  @Column({ type: 'bigint', name: 'last_ledger' })
  lastLedger: string;

  @Column({ type: 'text', nullable: true })
  cursor: string | null;
}

@Entity('vault_event')
@Index(['vault', 'processed', 'ledger'])
export class VaultEvent extends AbstractEntity {
  @PrimaryColumn({ type: 'varchar', length: 200, name: 'event_id' })
  eventId: string;

  @Column({ type: 'varchar', length: 56 })
  vault: string;

  @Column({ type: 'int' })
  type: KeeperEventType;

  @Column({ type: 'varchar', length: 64, name: 'tx_hash', nullable: true })
  txHash: string | null;

  @Column({ type: 'bigint' })
  ledger: string;

  @Column({ type: 'jsonb' })
  payload: Record<string, unknown>;

  @Column({ type: 'boolean', default: false })
  processed: boolean;
}

@Entity('swap_intent')
@Index(['vault', 'status'])
@Index(['signer'], { unique: true, where: '"status" = 2' })
export class SwapIntent extends AbstractEntity {
  @PrimaryColumn({ type: 'varchar', length: 64, name: 'intent_id' })
  intentId: string;

  @Column({ type: 'varchar', length: 56 })
  vault: string;

  @Column({ type: 'varchar', length: 56 })
  signer: string;

  @Column({ type: 'varchar', length: 200, name: 'trigger_event' })
  triggerEvent: string;

  @Column({ type: 'int' })
  side: SwapSide;

  @Column({ type: 'int', name: 'leg_index' })
  legIndex: number;

  @Column({ type: 'varchar', length: 56, name: 'token_in' })
  tokenIn: string;

  @Column({ type: 'varchar', length: 56, name: 'token_out' })
  tokenOut: string;

  @Column({ type: 'numeric', precision: 39, scale: 0, name: 'amount_in' })
  amountIn: string;

  @Column({ type: 'numeric', precision: 39, scale: 0, name: 'min_out' })
  minOut: string;

  @Column({ type: 'int', default: SwapStatus.PLANNED })
  status: SwapStatus;

  @Column({ type: 'varchar', length: 64, name: 'tx_hash', nullable: true })
  txHash: string | null;

  @Column({ type: 'bigint', name: 'valid_until', nullable: true })
  validUntil: string | null;

  /** Earliest ledger at which this hash could possibly have been submitted. */
  @Column({ type: 'bigint', name: 'submission_ledger', nullable: true })
  submissionLedger: string | null;

  @Column({
    type: 'numeric',
    precision: 39,
    scale: 0,
    name: 'amount_out',
    nullable: true,
  })
  amountOut: string | null;

  @Column({ type: 'varchar', length: 200, nullable: true })
  error: string | null;
}

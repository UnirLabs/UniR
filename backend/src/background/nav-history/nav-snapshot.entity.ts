import { Column, Entity, Index, PrimaryColumn } from 'typeorm';

import { AbstractEntity } from '@/database/entities/abstract.entity';

export enum NavSnapshotKind {
  /** Sampled from an on-chain `nav` simulation by the background worker. */
  LIVE = 1,
  /** Synthesized pre-launch/pre-sampler history (scripts/nav-history/backfill-nav.ts). */
  BACKFILL = 2,
}

/**
 * Time series of vault NAV/share. The PK (vault, sampled_at) also serves range scans;
 * the (vault, kind, sampled_at) index serves "first LIVE" lookups and backfill replaces.
 */
@Entity('nav_snapshot')
@Index(['vault', 'kind', 'sampledAt'])
export class NavSnapshot extends AbstractEntity {
  @PrimaryColumn({ type: 'varchar', length: 56 })
  vault: string;

  @PrimaryColumn({ type: 'timestamptz', name: 'sampled_at' })
  sampledAt: Date;

  @Column({ type: 'bigint', nullable: true })
  ledger: string | null;

  /** USDC base units (7 decimals) per whole share, as a decimal string. */
  @Column({ type: 'numeric', precision: 39, scale: 0, name: 'nav_per_share' })
  navPerShare: string;

  @Column({
    type: 'numeric',
    precision: 39,
    scale: 0,
    name: 'total_value',
    nullable: true,
  })
  totalValue: string | null;

  @Column({
    type: 'numeric',
    precision: 39,
    scale: 0,
    name: 'total_supply',
    nullable: true,
  })
  totalSupply: string | null;

  @Column({
    type: 'numeric',
    precision: 39,
    scale: 0,
    name: 'usdc_balance',
    nullable: true,
  })
  usdcBalance: string | null;

  /** `yahoo`, `fixed`, `yahoo-hourly` or `random-walk` (backfill); never `fallback`. */
  @Column({ type: 'varchar', length: 16, name: 'price_source' })
  priceSource: string;

  @Column({ type: 'smallint' })
  kind: NavSnapshotKind;
}

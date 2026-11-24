import type { VaultNavReading } from '@/libs/soroban/vault-reader';

import { NavSnapshot, NavSnapshotKind } from './nav-snapshot.entity';

export const NAV_SAMPLER_ACTOR = 'worker:nav-history';

export type NavReader = {
  readonly vault: string;
  nav(): Promise<VaultNavReading>;
};
export type NavSnapshotWriter = {
  /** Insert-or-ignore on the (vault, sampled_at) primary key. */
  save(row: NavSnapshot): Promise<void>;
};

/** Why a reading's prices cannot be trusted for the public chart. */
export type UntrustedPriceReason = 'fallback' | 'fixed' | 'stale';

export type NavSampleOutcome =
  | { status: 'WRITTEN'; snapshot: NavSnapshot }
  | { status: 'SKIPPED_UNTRUSTED_PRICES'; reason: UntrustedPriceReason };

export function untrustedPriceReason(
  reading: Pick<VaultNavReading, 'priceSource' | 'priceStale'>,
): UntrustedPriceReason | null {
  if (reading.priceSource === 'fallback') return 'fallback';
  if (reading.priceSource === 'fixed') return 'fixed';
  if (reading.priceStale) return 'stale';
  return null;
}

export function toLiveSnapshot(
  vault: string,
  reading: VaultNavReading,
  sampledAt: Date,
): NavSnapshot {
  return Object.assign(new NavSnapshot(), {
    vault,
    sampledAt,
    ledger: String(reading.ledger),
    navPerShare: reading.navPerShare.toString(),
    totalValue: reading.totalValue.toString(),
    totalSupply: reading.totalSupply.toString(),
    usdcBalance: reading.usdcBalance.toString(),
    priceSource: reading.priceSource,
    kind: NavSnapshotKind.LIVE,
    createdBy: NAV_SAMPLER_ACTOR,
    updatedBy: NAV_SAMPLER_ACTOR,
  });
}

/**
 * One sampler tick. Only fresh live market quotes are persisted: `fallback` is the
 * $100 placeholder used when no quote has ever been fetched, `fixed` is the $100
 * smoke-test source, and stale quotes are a cached last-known price. Persisting any
 * of them would put fake spikes or flat segments into the chart.
 */
export async function sampleNav(
  reader: NavReader,
  writer: NavSnapshotWriter,
  now: () => Date = () => new Date(),
): Promise<NavSampleOutcome> {
  const reading = await reader.nav();
  const reason = untrustedPriceReason(reading);
  if (reason) return { status: 'SKIPPED_UNTRUSTED_PRICES', reason };
  const snapshot = toLiveSnapshot(reader.vault, reading, now());
  await writer.save(snapshot);
  return { status: 'WRITTEN', snapshot };
}

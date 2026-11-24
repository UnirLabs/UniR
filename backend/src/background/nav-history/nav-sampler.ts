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

export type NavSampleOutcome =
  | { status: 'WRITTEN'; snapshot: NavSnapshot }
  | { status: 'SKIPPED_FALLBACK_PRICES' };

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
 * One sampler tick. `fallback` prices are the $100 placeholder used when no quote
 * has ever been fetched; persisting them would put fake spikes into the chart.
 */
export async function sampleNav(
  reader: NavReader,
  writer: NavSnapshotWriter,
  now: () => Date = () => new Date(),
): Promise<NavSampleOutcome> {
  const reading = await reader.nav();
  if (reading.priceSource === 'fallback')
    return { status: 'SKIPPED_FALLBACK_PRICES' };
  const snapshot = toLiveSnapshot(reader.vault, reading, now());
  await writer.save(snapshot);
  return { status: 'WRITTEN', snapshot };
}

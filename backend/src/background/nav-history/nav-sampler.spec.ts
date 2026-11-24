import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';

import { ConfigModule } from '@nestjs/config';

import type { VaultNavReading } from '@/libs/soroban/vault-reader';

import { BackgroundModule } from '../background.module';
import { fixture } from '../keeper/keeper-test-fixtures';
import { createNavHistoryConfig } from './nav-history.config';
import {
  NAV_SAMPLER_ACTOR,
  sampleNav,
  untrustedPriceReason,
} from './nav-sampler';
import { NavSnapshotKind } from './nav-snapshot.entity';

const reading = (
  overrides: Partial<VaultNavReading> = {},
): VaultNavReading => ({
  ledger: 4242,
  navPerShare: 16_228_350_729n,
  totalValue: 71_210_002n,
  totalSupply: 43_879n,
  usdcBalance: 7_121_000n,
  priceSource: 'yahoo',
  priceStale: false,
  ...overrides,
});

describe('sampleNav', () => {
  it('writes a LIVE snapshot with decimal-string chain quantities', async () => {
    const save = jest.fn().mockResolvedValue(undefined);
    const at = new Date('2026-11-24T10:00:00.000Z');
    const outcome = await sampleNav(
      { vault: 'CVAULT', nav: () => Promise.resolve(reading()) },
      { save },
      () => at,
    );
    expect(outcome.status).toBe('WRITTEN');
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({
        vault: 'CVAULT',
        sampledAt: at,
        ledger: '4242',
        navPerShare: '16228350729',
        totalValue: '71210002',
        totalSupply: '43879',
        usdcBalance: '7121000',
        priceSource: 'yahoo',
        kind: NavSnapshotKind.LIVE,
        createdBy: NAV_SAMPLER_ACTOR,
        updatedBy: NAV_SAMPLER_ACTOR,
      }),
    );
  });

  it.each([
    ['fallback', { priceSource: 'fallback' }],
    ['fixed', { priceSource: 'fixed' }],
    ['stale', { priceStale: true }],
    ['fallback', { priceSource: 'fallback', priceStale: true }],
    ['fixed', { priceSource: 'fixed', priceStale: true }],
  ] as const)(
    'never persists %s quotes',
    async (reason, overrides: Partial<VaultNavReading>) => {
      const save = jest.fn();
      const outcome = await sampleNav(
        { vault: 'CVAULT', nav: () => Promise.resolve(reading(overrides)) },
        { save },
      );
      expect(outcome).toEqual({ status: 'SKIPPED_UNTRUSTED_PRICES', reason });
      expect(save).not.toHaveBeenCalled();
    },
  );

  it('trusts only fresh yahoo readings', () => {
    expect(
      untrustedPriceReason({ priceSource: 'yahoo', priceStale: false }),
    ).toBeNull();
    expect(
      untrustedPriceReason({ priceSource: 'yahoo', priceStale: true }),
    ).toBe('stale');
  });

  it('propagates reader failures without writing', async () => {
    const save = jest.fn();
    await expect(
      sampleNav(
        { vault: 'CVAULT', nav: () => Promise.reject(new Error('rpc')) },
        { save },
      ),
    ).rejects.toThrow('rpc');
    expect(save).not.toHaveBeenCalled();
  });
});

describe('NAV history config', () => {
  const dir = mkdtempSync(resolve(tmpdir(), 'nav-history-config-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it('is disabled by default with a 10 minute interval and loads nothing', () => {
    expect(createNavHistoryConfig({})).toEqual({
      enabled: false,
      intervalMs: 600_000,
    });
  });

  it('loads the public manifest and RPC URL without any secret key', () => {
    const { manifest } = fixture();
    const path = resolve(dir, 'deployment.json');
    writeFileSync(path, JSON.stringify(manifest));
    const config = createNavHistoryConfig({
      NAV_HISTORY_ENABLED: 'true',
      NAV_HISTORY_INTERVAL_MS: '300000',
      STELLAR_NETWORK: 'TESTNET',
      KEEPER_MANIFEST_PATH: path,
    });
    expect(config).toMatchObject({
      enabled: true,
      intervalMs: 300_000,
      rpcUrl: 'https://soroban-testnet.stellar.org',
    });
    expect(config.manifest?.contracts.vault).toBe(manifest.contracts.vault);
    expect(JSON.stringify(config)).not.toMatch(/S[A-Z2-7]{55}/);
  });

  it('fails closed on non-TESTNET, insecure RPC or invalid intervals', () => {
    expect(() =>
      createNavHistoryConfig({ NAV_HISTORY_ENABLED: 'true' }),
    ).toThrow('TESTNET');
    const { manifest } = fixture();
    const path = resolve(dir, 'deployment-http.json');
    writeFileSync(path, JSON.stringify(manifest));
    expect(() =>
      createNavHistoryConfig({
        NAV_HISTORY_ENABLED: 'true',
        STELLAR_NETWORK: 'TESTNET',
        KEEPER_MANIFEST_PATH: path,
        STELLAR_RPC_URL: 'http://user:pass@rpc.example',
      }),
    ).toThrow('HTTPS');
    expect(() =>
      createNavHistoryConfig({ NAV_HISTORY_INTERVAL_MS: '1000' }),
    ).toThrow();
  });

  it('registers the sampler independently of the keeper', async () => {
    await ConfigModule.forRoot({ ignoreEnvFile: true });
    const previous = {
      keeper: process.env.KEEPER_ENABLED,
      nav: process.env.NAV_HISTORY_ENABLED,
    };
    delete process.env.KEEPER_ENABLED;
    process.env.NAV_HISTORY_ENABLED = 'true';
    try {
      const { NavHistoryModule } = await import('./nav-history.module');
      expect((await BackgroundModule.register()).imports).toEqual([
        NavHistoryModule,
      ]);
      process.env.NAV_HISTORY_ENABLED = 'false';
      expect((await BackgroundModule.register()).imports).toEqual([]);
    } finally {
      if (previous.keeper !== undefined)
        process.env.KEEPER_ENABLED = previous.keeper;
      if (previous.nav === undefined) delete process.env.NAV_HISTORY_ENABLED;
      else process.env.NAV_HISTORY_ENABLED = previous.nav;
    }
  });
});

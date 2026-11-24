import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';

import { ConfigModule } from '@nestjs/config';
import { IsInt } from 'class-validator';

import {
  keeperManifestPath,
  parseKeeperDeployment,
} from '@/libs/soroban/keeper-deployment';
import validateConfig from '@/utils/validate-config';

import { BackgroundModule } from '../background.module';
import { fixture } from './keeper-test-fixtures';
import { createKeeperConfig } from './keeper.config';

const dir = mkdtempSync(resolve(tmpdir(), 'keeper-config-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('public deployment and fail-closed config', () => {
  it('does not need a key/manifest/RPC or register a queue when disabled', async () => {
    expect(createKeeperConfig({})).toMatchObject({
      enabled: false,
      minLeg: '100000',
      pollIntervalMs: 5000,
    });
    await ConfigModule.forRoot({ ignoreEnvFile: true });
    const previous = process.env.KEEPER_ENABLED;
    delete process.env.KEEPER_ENABLED;
    try {
      expect((await BackgroundModule.register()).imports).toEqual([]);
    } finally {
      if (previous !== undefined) process.env.KEEPER_ENABLED = previous;
    }
  });
  it('coerces numeric env strings (as loaded from .env)', () => {
    expect(
      createKeeperConfig({
        KEEPER_POLL_INTERVAL_MS: '7000',
        KEEPER_LOW_WATERMARK_BPS: '4000',
      }),
    ).toMatchObject({ pollIntervalMs: 7000, lowWatermarkBps: 4000 });
  });

  it('accepts v2 independently of admin secrets, defaults to execution ledger, allows explicit start without clamping', () => {
    const { manifest, key } = fixture();
    const path = resolve(dir, 'deployment.json');
    writeFileSync(path, JSON.stringify(manifest));
    const env = {
      KEEPER_ENABLED: 'true',
      STELLAR_NETWORK: 'TESTNET',
      KEEPER_MANIFEST_PATH: path,
      UNIR_KEEPER_SECRET_KEY: key.secret(),
    };
    expect(createKeeperConfig(env).startLedger).toBe(100);
    expect(
      createKeeperConfig({ ...env, KEEPER_START_LEDGER: '1' }).startLedger,
    ).toBe(1);
    expect(() =>
      createKeeperConfig({ ...env, STELLAR_NETWORK: 'PUBLIC' }),
    ).toThrow('TESTNET');
    expect(() =>
      createKeeperConfig({ ...env, UNIR_INVESTOR_SECRET_KEY: key.secret() }),
    ).toThrow('distinct');
    expect(() =>
      createKeeperConfig({ ...env, UNIR_KEEPER_SECRET_KEY: 'invalid-secret' }),
    ).toThrow('withheld');
  });
  it('observe mode needs no signing key and never exposes one', () => {
    const { manifest, key } = fixture();
    const path = resolve(dir, 'observe-deployment.json');
    writeFileSync(path, JSON.stringify(manifest));
    const env = {
      KEEPER_ENABLED: 'true',
      KEEPER_MODE: 'observe',
      STELLAR_NETWORK: 'TESTNET',
      KEEPER_MANIFEST_PATH: path,
    };
    expect(createKeeperConfig(env)).toMatchObject({
      enabled: true,
      mode: 'observe',
      startLedger: 100,
      rpcUrl: 'https://soroban-testnet.stellar.org',
    });
    const withKey = createKeeperConfig({
      ...env,
      UNIR_KEEPER_SECRET_KEY: key.secret(),
    });
    expect(withKey.secretKey).toBeUndefined();
    expect(JSON.stringify(withKey)).not.toContain(key.secret());
    expect(() =>
      createKeeperConfig({ ...env, STELLAR_NETWORK: 'PUBLIC' }),
    ).toThrow('TESTNET');
    expect(() =>
      createKeeperConfig({ ...env, STELLAR_RPC_URL: 'http://rpc.example' }),
    ).toThrow('HTTPS');
    expect(() => createKeeperConfig({ ...env, KEEPER_MODE: 'sign' })).toThrow(
      'KEEPER_MODE',
    );
  });
  it('rejects v1, pending receipts, altered weights/WASM/history/accounts', () => {
    const { manifest, prior } = fixture();
    expect(parseKeeperDeployment(manifest)).toEqual(manifest);
    expect(() => parseKeeperDeployment(prior)).toThrow('v2');
    for (const mutate of [
      (m: any) => (m.upgrades[0].transactions.set_execution.status = 'PENDING'),
      (m: any) => (m.feeds[0].weightBps = 5000),
      (m: any) => (m.wasmHashes.mockSodax = 'bad'),
      (m: any) => (m.history = []),
      (m: any) => (m.keeper = m.issuer),
      (m: any) => (m.executionStartLedger = 101),
      (m: any) => (m.usdcIssuer = m.issuer),
    ]) {
      const copy = structuredClone(manifest);
      mutate(copy);
      expect(() => parseKeeperDeployment(copy)).toThrow();
    }
  });
  it('resolves the same absolute default from src and compiled dist without cwd assumptions', () => {
    expect(
      keeperManifestPath(undefined, resolve(__dirname, '../../libs/soroban')),
    ).toEqual(
      keeperManifestPath(
        undefined,
        resolve(__dirname, '../../../dist/libs/soroban'),
      ),
    );
    expect(keeperManifestPath('/absolute/test.json')).toBe(
      '/absolute/test.json',
    );
  });
  it('never logs invalid secret values or interpolated custom validator messages', () => {
    class Secrets {
      @IsInt({ message: 'secret is $value' }) UNIR_KEEPER_SECRET_KEY: number;
    }
    const secret = 'a-deliberately-invalid-secret';
    const logger = jest.spyOn(console, 'error').mockImplementation();
    try {
      let message = '';
      try {
        validateConfig({ UNIR_KEEPER_SECRET_KEY: secret }, Secrets);
      } catch (e) {
        message = String(e);
      }
      expect(message).toContain('UNIR_KEEPER_SECRET_KEY');
      expect(message).not.toContain(secret);
      expect(message).not.toContain('secret is');
      expect(logger).not.toHaveBeenCalled();
    } finally {
      logger.mockRestore();
    }
  });
});

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';

import { Keypair, rpc } from '@stellar/stellar-sdk';

import { fixture } from '@/background/keeper/keeper-test-fixtures';

import { KeeperPublicDeployment } from './keeper-public-deployment';

const directory = mkdtempSync(resolve(tmpdir(), 'keeper-read-api-'));
afterAll(() => rmSync(directory, { recursive: true, force: true }));

describe('public-only API deployment reader', () => {
  const previous = {
    enabled: process.env.KEEPER_ENABLED,
    path: process.env.KEEPER_MANIFEST_PATH,
    secret: process.env.UNIR_KEEPER_SECRET_KEY,
    mode: process.env.KEEPER_MODE,
  };
  afterEach(() => {
    for (const [key, value] of [
      ['KEEPER_ENABLED', previous.enabled],
      ['KEEPER_MANIFEST_PATH', previous.path],
      ['UNIR_KEEPER_SECRET_KEY', previous.secret],
      ['KEEPER_MODE', previous.mode],
    ]) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    jest.restoreAllMocks();
  });
  it('reads v2 public data even with an invalid keeper key and never constructs a signer or calls RPC', () => {
    const f = fixture();
    const path = resolve(directory, 'valid.json');
    writeFileSync(path, JSON.stringify(f.manifest));
    process.env.KEEPER_ENABLED = 'true';
    process.env.KEEPER_MANIFEST_PATH = path;
    process.env.UNIR_KEEPER_SECRET_KEY = 'INVALID_MUST_NOT_BE_READ';
    const key = jest.spyOn(Keypair, 'fromSecret');
    const network = jest.spyOn(rpc.Server.prototype, 'getNetwork');
    expect(new KeeperPublicDeployment().read()).toEqual({
      enabled: true,
      manifest: f.manifest,
    });
    expect(key).not.toHaveBeenCalled();
    expect(network).not.toHaveBeenCalled();
  });
  it('handles v1, missing and malformed manifests as not ready, without leaking IO errors or paths', () => {
    const f = fixture();
    process.env.KEEPER_ENABLED = 'true';
    for (const [name, content] of [
      ['v1.json', JSON.stringify(f.prior)],
      ['broken.json', 'PRIVATE_IO_DETAIL'],
    ]) {
      const path = resolve(directory, name);
      writeFileSync(path, content);
      process.env.KEEPER_MANIFEST_PATH = path;
      expect(new KeeperPublicDeployment().read()).toEqual({
        enabled: true,
        manifest: null,
      });
    }
    process.env.KEEPER_MANIFEST_PATH = resolve(directory, 'missing.json');
    expect(new KeeperPublicDeployment().read()).toEqual({
      enabled: true,
      manifest: null,
    });
    // An observer ingests only; the public status must not claim execution.
    process.env.KEEPER_MODE = 'observe';
    expect(new KeeperPublicDeployment().read()).toEqual({
      enabled: false,
      manifest: null,
    });
    delete process.env.KEEPER_MODE;
    delete process.env.KEEPER_ENABLED;
    expect(new KeeperPublicDeployment().read()).toEqual({
      enabled: false,
      manifest: null,
    });
  });
});

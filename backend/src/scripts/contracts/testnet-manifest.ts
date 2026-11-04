import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { Asset, Networks, StrKey } from '@stellar/stellar-sdk';

import {
  parseKeeperDeployment,
  type KeeperDeployment,
} from '../../libs/soroban/keeper-deployment';
import { FEEDS } from './lazer-payload';
import type { TestnetEnv } from './testnet-env';
import { check } from './testnet-env';
import type { Receipt } from './testnet-rpc';
import { MANIFEST_PATH, readJson, REPO_DIR } from './testnet-rpc';

export type ManifestV1 = {
  version: 1;
  network: 'TESTNET';
  networkPassphrase: string;
  runId: string;
  createdAt: string;
  mockOracle: true;
  issuer: string;
  usdcIssuer: string;
  wasmHashes: { mockPythLazer: string; indexVault: string };
  contracts: { oracle: string; vault: string; usdc: string };
  feeds: { code: string; feedId: number; token: string; weightBps: number }[];
  transactions: Record<string, Receipt>;
};

export type Manifest = ManifestV1 | KeeperDeployment;

function loadArtifact(name: string) {
  const bytes = readFileSync(
    resolve(REPO_DIR, `contracts/target/wasm32v1-none/release/${name}.wasm`),
  );
  return { bytes, hash: createHash('sha256').update(bytes).digest('hex') };
}

/** Keep the week-1 two-artifact shape unchanged. */
export function loadWasm() {
  return {
    mockPythLazer: loadArtifact('unir_mock_pyth_lazer'),
    indexVault: loadArtifact('unir_index_vault'),
  };
}

export function loadWeek2Wasm() {
  return { ...loadWasm(), mockSodax: loadArtifact('unir_mock_sodax') };
}

export function loadManifest(env: TestnetEnv, path = MANIFEST_PATH): Manifest {
  const manifest = readJson<Manifest>(path);
  check(
    (manifest.version === 1 || manifest.version === 2) &&
      manifest.network === 'TESTNET' &&
      manifest.networkPassphrase === Networks.TESTNET &&
      manifest.mockOracle === true,
    'Not a supported TESTNET mock deployment manifest.',
  );
  check(
    manifest.issuer === env.admin.publicKey() &&
      manifest.usdcIssuer === env.usdcIssuer &&
      manifest.contracts?.usdc === env.usdc,
    'Manifest accounts/USDC do not match the environment.',
  );
  check(
    StrKey.isValidContract(manifest.contracts.vault) &&
      StrKey.isValidContract(manifest.contracts.oracle),
    'Invalid manifest contract IDs.',
  );
  check(
    manifest.feeds?.length === FEEDS.length &&
      FEEDS.every((feed, index) => {
        const item = manifest.feeds[index];
        return (
          item.code === feed.code &&
          item.feedId === feed.feedId &&
          item.weightBps === 2500 &&
          item.token ===
            new Asset(feed.code, manifest.issuer).contractId(Networks.TESTNET)
        );
      }),
    'Manifest feed mapping does not match the approved four-asset basket.',
  );
  check(
    Object.values(manifest.wasmHashes).every((hash) =>
      /^[a-f0-9]{64}$/.test(hash),
    ),
    'Invalid manifest WASM hashes.',
  );
  check(
    Object.values(manifest.transactions).length >= 4 &&
      Object.values(manifest.transactions).every(
        (receipt) =>
          receipt.status === 'SUCCESS' && /^[a-f0-9]{64}$/.test(receipt.hash),
      ),
    'Manifest must contain confirmed deployment receipts.',
  );
  return manifest.version === 2 ? parseKeeperDeployment(manifest) : manifest;
}

export async function verifyDeployedWasm(
  env: TestnetEnv,
  manifest: Manifest,
): Promise<void> {
  const contracts = [
    [manifest.contracts.oracle, manifest.wasmHashes.mockPythLazer],
    [manifest.contracts.vault, manifest.wasmHashes.indexVault],
  ];
  if (manifest.version === 2)
    contracts.push([
      manifest.contracts.mockSodax,
      manifest.wasmHashes.mockSodax,
    ]);
  for (const [id, hash] of contracts) {
    const instance = await env.server.getContractInstance(id);
    check(
      instance.executable.type === 'contractExecutableWasm' &&
        Buffer.from(instance.executable.wasmHash.value).toString('hex') ===
          hash,
      'On-chain WASM differs from the public deployment manifest.',
    );
  }
}

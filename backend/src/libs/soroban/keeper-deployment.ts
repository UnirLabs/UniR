import { existsSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';

import { Asset, Networks, StrKey } from '@stellar/stellar-sdk';

import { FEEDS } from './lazer-payload';
import { check, PublicError } from './testnet-safety';

export type DeploymentReceipt = {
  status: 'SUCCESS';
  hash: string;
  ledger: number;
  [key: string]: unknown;
};
export type PublicDeploymentV1 = {
  version: 1;
  network: 'TESTNET';
  networkPassphrase: string;
  mockOracle: true;
  runId: string;
  createdAt: string;
  issuer: string;
  usdcIssuer: string;
  contracts: { vault: string; oracle: string; usdc: string };
  feeds: { code: string; feedId: number; token: string; weightBps: number }[];
  wasmHashes: { indexVault: string; mockPythLazer: string };
  transactions: Record<string, DeploymentReceipt>;
};
export type KeeperDeployment = Omit<
  PublicDeploymentV1,
  'version' | 'contracts' | 'wasmHashes'
> & {
  version: 2;
  contracts: PublicDeploymentV1['contracts'] & { mockSodax: string };
  wasmHashes: PublicDeploymentV1['wasmHashes'] & { mockSodax: string };
  keeper: string;
  executionStartLedger: number;
  upgrades: {
    createdAt: string;
    fromWasmHash: string;
    toWasmHash: string;
    transactions: Record<string, DeploymentReceipt>;
  }[];
  history: PublicDeploymentV1[];
};

const hash = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const positive = (value: unknown): value is number =>
  Number.isSafeInteger(value) && Number(value) > 0;
const date = (value: unknown) =>
  typeof value === 'string' && Number.isFinite(Date.parse(value));
function object(value: unknown): Record<string, any> {
  check(
    value !== null && typeof value === 'object' && !Array.isArray(value),
    'Invalid public deployment object.',
  );
  return value as Record<string, any>;
}
function receipts(value: unknown): void {
  const items = Object.values(object(value)).map(object);
  check(
    items.length > 0 &&
      items.every(
        (r) => r.status === 'SUCCESS' && hash(r.hash) && positive(r.ledger),
      ),
    'Deployment receipts must be confirmed SUCCESS with ledgers.',
  );
}
function base(value: unknown): void {
  const m = object(value);
  check(
    m.network === 'TESTNET' &&
      m.networkPassphrase === Networks.TESTNET &&
      m.mockOracle === true,
    'Only TESTNET mock deployments are supported.',
  );
  check(
    typeof m.runId === 'string' && m.runId.length > 0 && date(m.createdAt),
    'Invalid deployment metadata.',
  );
  check(
    typeof m.issuer === 'string' &&
      StrKey.isValidEd25519PublicKey(m.issuer) &&
      typeof m.usdcIssuer === 'string' &&
      StrKey.isValidEd25519PublicKey(m.usdcIssuer),
    'Invalid deployment public accounts.',
  );
  const contracts = object(m.contracts);
  check(
    ['vault', 'oracle', 'usdc'].every(
      (k) =>
        typeof contracts[k] === 'string' &&
        StrKey.isValidContract(contracts[k]),
    ),
    'Invalid deployment contract IDs.',
  );
  check(
    contracts.usdc ===
      new Asset('USDC', m.usdcIssuer).contractId(Networks.TESTNET),
    'Deployment USDC does not match its issuer.',
  );
  check(
    Array.isArray(m.feeds) &&
      m.feeds.length === FEEDS.length &&
      FEEDS.every((f, i) => {
        const item = object(m.feeds[i]);
        return (
          item.code === f.code &&
          item.feedId === f.feedId &&
          item.weightBps === 2500 &&
          item.token ===
            new Asset(f.code, m.issuer).contractId(Networks.TESTNET)
        );
      }),
    'Deployment must use the approved four-asset basket.',
  );
  const hashes = object(m.wasmHashes);
  check(
    hash(hashes.indexVault) && hash(hashes.mockPythLazer),
    'Invalid deployment WASM hashes.',
  );
  receipts(m.transactions);
}

/** Public-only parser; neither admin seed nor script modules are needed by workers. */
export function parseKeeperDeployment(value: unknown): KeeperDeployment {
  try {
    base(value);
    const m = object(value);
    check(m.version === 2, 'Enabled keeper requires deployment manifest v2.');
    check(
      typeof m.keeper === 'string' &&
        StrKey.isValidEd25519PublicKey(m.keeper) &&
        m.keeper !== m.issuer,
      'Invalid or non-distinct keeper public account.',
    );
    check(positive(m.executionStartLedger), 'Invalid execution start ledger.');
    check(
      typeof m.contracts.mockSodax === 'string' &&
        StrKey.isValidContract(m.contracts.mockSodax) &&
        hash(m.wasmHashes.mockSodax),
      'Invalid Mock SODAX deployment.',
    );
    check(
      new Set(Object.values(m.contracts)).size === 4,
      'Deployment contracts must be distinct.',
    );
    check(
      Array.isArray(m.history) && m.history.length > 0,
      'Missing complete v1 deployment history.',
    );
    for (const prior of m.history) {
      base(prior);
      check(
        prior.version === 1 &&
          prior.contracts.vault === m.contracts.vault &&
          prior.issuer === m.issuer &&
          prior.usdcIssuer === m.usdcIssuer &&
          prior.contracts.oracle === m.contracts.oracle,
        'Invalid in-place upgrade history.',
      );
    }
    check(
      Array.isArray(m.upgrades) && m.upgrades.length > 0,
      'Missing upgrade evidence.',
    );
    let previousHash = m.history[m.history.length - 1].wasmHashes.indexVault;
    for (const raw of m.upgrades) {
      const upgrade = object(raw);
      check(
        date(upgrade.createdAt) &&
          hash(upgrade.fromWasmHash) &&
          hash(upgrade.toWasmHash) &&
          upgrade.fromWasmHash === previousHash,
        'Invalid WASM upgrade chain.',
      );
      receipts(upgrade.transactions);
      previousHash = upgrade.toWasmHash;
    }
    check(
      previousHash === m.wasmHashes.indexVault &&
        Object.values(m.upgrades[m.upgrades.length - 1].transactions).some(
          (r: any) => r.ledger === m.executionStartLedger,
        ),
      'Execution start must have a confirmed upgrade receipt.',
    );
    return m as KeeperDeployment;
  } catch (error) {
    if (error instanceof PublicError) throw error;
    throw new PublicError('Invalid public keeper deployment manifest.');
  }
}

/** Walk from this module, not cwd: works in src, dist and backend launch directories. */
export function keeperManifestPath(
  path?: string,
  moduleDirectory = __dirname,
): string {
  let directory = moduleDirectory;
  while (
    !existsSync(resolve(directory, 'package.json')) ||
    !existsSync(resolve(directory, 'nest-cli.json'))
  ) {
    const parent = dirname(directory);
    check(parent !== directory, 'Cannot resolve backend deployment root.');
    directory = parent;
  }
  const root = resolve(directory, '..');
  return path && isAbsolute(path)
    ? path
    : resolve(root, path || 'contracts/deployments/testnet.json');
}
export function loadKeeperDeployment(path: string): KeeperDeployment {
  try {
    return parseKeeperDeployment(JSON.parse(readFileSync(path, 'utf8')));
  } catch (error) {
    if (error instanceof PublicError) throw error;
    throw new PublicError('Cannot read public keeper deployment manifest.');
  }
}

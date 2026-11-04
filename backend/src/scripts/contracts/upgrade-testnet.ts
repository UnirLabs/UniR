import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  Address,
  Contract,
  contract,
  Networks,
  Operation,
  scValToNative,
  StrKey,
} from '@stellar/stellar-sdk';

import {
  parseKeeperDeployment,
  type KeeperDeployment,
} from '../../libs/soroban/keeper-deployment';
import {
  assertTestnet,
  check,
  loadTestnetEnv,
  reportFailure,
  type TestnetEnv,
} from './testnet-env';
import {
  loadManifest,
  loadWeek2Wasm,
  verifyDeployedWasm,
  type ManifestV1,
} from './testnet-manifest';
import {
  Journal,
  json,
  MANIFEST_PATH,
  readJson,
  STATE_DIR,
  TestnetRpc,
  withScriptLock,
  writePublicJson,
} from './testnet-rpc';
import {
  deployedHash,
  executionConfig,
  loadUpgradeKeeper,
  samePublic,
  SET_EXECUTION_LABEL,
  STOCK_INVENTORY,
  UPGRADE_VAULT_LABEL,
  vaultSnapshot,
  verifyExecution,
  verifyMarkets,
  verifyVaultConfig,
  type UpgradeSnapshot,
} from './upgrade-testnet-helpers';

type Artifacts = ReturnType<typeof loadWeek2Wasm>;
export type UpgradePaths = {
  manifest: string;
  journal: string;
  checkpoint: string;
};
type Checkpoint = {
  runId: string;
  identity: string;
  createdAt: string;
  manifest: ManifestV1;
  before: UpgradeSnapshot;
};
const digest = (value: string | Buffer) =>
  createHash('sha256').update(value).digest('hex');
const uploadLabel = (name: string) => `upgrade-upload-${name}`;
const deployLabel = 'deploy-mock-sodax';

function labels(manifest: ManifestV1): string[] {
  return [
    uploadLabel('indexVault'),
    uploadLabel('mockSodax'),
    deployLabel,
    'market-USDC',
    ...manifest.feeds.flatMap((f) => [
      `market-${f.code}`,
      `inventory-${f.code}`,
    ]),
    UPGRADE_VAULT_LABEL,
    SET_EXECUTION_LABEL,
  ];
}
async function reconcile(
  runner: TestnetRpc,
  manifest: ManifestV1,
): Promise<void> {
  const allowed = new Set(labels(manifest));
  for (const [label, receipt] of Object.entries(
    runner.journal!.state.transactions,
  )) {
    check(
      allowed.has(label) &&
        receipt.source === runner.env.admin.publicKey() &&
        /^[a-f0-9]{64}$/.test(receipt.hash),
      'Unexpected upgrade journal receipt; manual reconciliation required.',
    );
    // Existing hash path only: TestnetRpc confirms it before inspecting operations.
    // Unknown/failed outcomes stop the whole upgrade before ANY new signature.
    await runner.send(label, runner.env.admin, [], false);
  }
}
function checkpoint(
  path: string,
  journal: Journal,
  manifest: ManifestV1,
  before: UpgradeSnapshot,
): Checkpoint {
  if (existsSync(path)) {
    const saved = readJson<Checkpoint>(path);
    check(
      saved.identity === journal.state.identity &&
        saved.runId === journal.state.runId,
      'Upgrade checkpoint identity mismatch.',
    );
    samePublic(
      saved.manifest,
      manifest,
      'Upgrade checkpoint manifest changed.',
    );
    samePublic(
      before,
      saved.before,
      'Vault balances/shares/config changed since the upgrade checkpoint; manual review required.',
    );
    return saved;
  }
  check(
    Object.keys(journal.state.transactions).length === 0,
    'Missing pre-send upgrade checkpoint; refusing to adopt changed state.',
  );
  const saved = {
    runId: journal.state.runId,
    identity: journal.state.identity,
    createdAt: new Date().toISOString(),
    manifest,
    before,
  };
  writePublicJson(path, saved);
  return saved;
}
async function prepareSpecs(
  wasm: Artifacts,
  env: TestnetEnv,
  manifest: ManifestV1,
  keeper: string,
) {
  for (const artifact of Object.values(wasm))
    check(
      digest(artifact.bytes) === artifact.hash,
      'Build artifact hash mismatch.',
    );
  check(
    wasm.mockPythLazer.hash === manifest.wasmHashes.mockPythLazer,
    'Upgrade must retain the existing oracle WASM; rebuild the approved oracle.',
  );
  check(
    wasm.indexVault.hash !== manifest.wasmHashes.indexVault,
    'Built vault is not a new v2 WASM.',
  );
  const vault = await contract.Spec.fromWasm(wasm.indexVault.bytes);
  const manager = await contract.Spec.fromWasm(wasm.mockSodax.bytes);
  const constructor = manager.funcArgsToScVals('__constructor', {
    admin: env.admin.publicKey(),
    oracle: manifest.contracts.oracle,
    max_price_age_secs: 300n,
    fee_bps: 0,
  });
  check(
    constructor.length === 4,
    'Mock SODAX constructor must have four arguments.',
  );
  manager.funcArgsToScVals('set_market', {
    token: manifest.contracts.usdc,
    feed_id: 0,
    decimals: 7,
  });
  vault.funcArgsToScVals('upgrade', {
    new_wasm_hash: Buffer.from(wasm.indexVault.hash, 'hex'),
  });
  vault.funcArgsToScVals('set_execution', {
    execution: executionConfig(manifest.contracts.oracle, keeper),
  });
  const swap = vault.funcArgsToScVals('execute_swap', {
    intent_id: Buffer.alloc(32),
    token_in: manifest.contracts.usdc,
    token_out: manifest.feeds[0].token,
    amount_in: 1n,
    min_amount_out: 1n,
    price_update: Buffer.alloc(0),
  });
  check(
    swap.length === 6,
    'Vault v2 execute_swap ABI must have exactly six arguments.',
  );
  return { vault, manager, constructor };
}
async function uploadAndDeploy(
  runner: TestnetRpc,
  wasm: Artifacts,
  constructorArgs: ReturnType<contract.Spec['funcArgsToScVals']>,
): Promise<string> {
  for (const name of ['indexVault', 'mockSodax'] as const) {
    const result = await runner.send(
      uploadLabel(name),
      runner.env.admin,
      [Operation.uploadContractWasm({ wasm: wasm[name].bytes })],
      true,
    );
    check(
      result &&
        Buffer.from(scValToNative(result)).toString('hex') === wasm[name].hash,
      'Uploaded upgrade WASM hash differs from the build.',
    );
  }
  const result = await runner.send(
    deployLabel,
    runner.env.admin,
    [
      Operation.createCustomContract({
        address: new Address(runner.env.admin.publicKey()),
        wasmHash: Buffer.from(wasm.mockSodax.hash, 'hex'),
        salt: createHash('sha256')
          .update(`${runner.journal!.state.runId}:${deployLabel}`)
          .digest(),
        constructorArgs,
      }),
    ],
    true,
    true,
  );
  check(result, 'Mock SODAX deployment omitted its contract ID.');
  const manager = scValToNative(result);
  check(
    typeof manager === 'string' && StrKey.isValidContract(manager),
    'Invalid Mock SODAX contract ID.',
  );
  check(
    (await deployedHash(runner.env, manager)) === wasm.mockSodax.hash,
    'Deployed Mock SODAX WASM mismatch.',
  );
  return manager;
}
async function fundMarkets(
  runner: TestnetRpc,
  manifest: ManifestV1,
  manager: string,
): Promise<void> {
  check(
    manager !== manifest.contracts.vault &&
      manager !== manifest.contracts.oracle &&
      manager !== manifest.contracts.usdc,
    'Mock SODAX must be a distinct contract.',
  );
  await runner.invoke('market-USDC', runner.env.admin, manager, 'set_market', {
    token: manifest.contracts.usdc,
    feed_id: 0,
    decimals: 7,
  });
  for (const feed of manifest.feeds) {
    check(
      (await runner.read(feed.token, 'admin')) === manifest.issuer,
      'Stock issuer differs from the deployment manifest.',
    );
    await runner.invoke(
      `market-${feed.code}`,
      runner.env.admin,
      manager,
      'set_market',
      { token: feed.token, feed_id: feed.feedId, decimals: 7 },
    );
    // Deliberately mint stock only. USDC is NEVER minted or substituted.
    await runner.invoke(
      `inventory-${feed.code}`,
      runner.env.admin,
      feed.token,
      'mint',
      { to: manager, amount: STOCK_INVENTORY },
    );
    samePublic(
      await runner.read(manager, 'inventory', { token: feed.token }),
      STOCK_INVENTORY,
      'Mock stock inventory differs from five tokens.',
    );
  }
  samePublic(
    await runner.read(manager, 'inventory', { token: manifest.contracts.usdc }),
    0n,
    'Unexpected USDC inventory before trading.',
  );
  await verifyMarkets(runner, manifest, manager);
}
function buildManifest(
  prior: ManifestV1,
  journal: Journal,
  saved: Checkpoint,
  wasm: Artifacts,
  manager: string,
  keeper: string,
): KeeperDeployment {
  for (const [label, receipt] of Object.entries(journal.state.transactions)) {
    check(
      receipt.status === 'SUCCESS' &&
        receipt.ledger &&
        (label.startsWith('upgrade-upload-') || receipt.sourceAccountAuth > 0),
      'Upgrade receipts must be confirmed and source-account authorized.',
    );
  }
  check(
    labels(prior).every(
      (label) => journal.state.transactions[label]?.status === 'SUCCESS',
    ),
    'Upgrade journal is missing confirmed steps.',
  );
  return parseKeeperDeployment({
    ...prior,
    version: 2,
    contracts: { ...prior.contracts, mockSodax: manager },
    wasmHashes: {
      ...prior.wasmHashes,
      indexVault: wasm.indexVault.hash,
      mockSodax: wasm.mockSodax.hash,
    },
    keeper,
    executionStartLedger:
      journal.state.transactions[SET_EXECUTION_LABEL].ledger,
    transactions: { ...prior.transactions, ...journal.state.transactions },
    history: [prior],
    upgrades: [
      {
        createdAt: saved.createdAt,
        fromWasmHash: prior.wasmHashes.indexVault,
        toWasmHash: wasm.indexVault.hash,
        transactions: { ...journal.state.transactions },
      },
    ],
  });
}

async function resumeUpgrade(input: {
  env: TestnetEnv;
  manifest: ManifestV1;
  wasm: Artifacts;
  keeper: string;
  original: string;
  paths?: UpgradePaths;
}) {
  const { env, manifest, wasm, keeper, original, paths } = input;
  const journalPath =
    paths?.journal ??
    resolve(STATE_DIR, `upgrade-${manifest.contracts.vault}.json`);
  const identity = json({
    purpose: 'week2-in-place-upgrade',
    network: Networks.TESTNET,
    priorManifest: digest(original),
    vault: manifest.contracts.vault,
    issuer: manifest.issuer,
    investor: env.investor.publicKey(),
    keeper,
    toWasmHash: wasm.indexVault.hash,
    mockSodaxHash: wasm.mockSodax.hash,
  });
  const journal = new Journal(journalPath, identity); // No --fresh, ever.
  const runner = new TestnetRpc(env, journal);
  check(
    labels(manifest).every((label) => !manifest.transactions[label]),
    'Upgrade receipt labels collide with prior deployment history.',
  );
  await reconcile(runner, manifest);
  check(
    (await deployedHash(env, manifest.contracts.oracle)) ===
      manifest.wasmHashes.mockPythLazer,
    'Oracle WASM changed.',
  );
  const currentHash = await deployedHash(env, manifest.contracts.vault);
  const upgraded =
    journal.state.transactions[UPGRADE_VAULT_LABEL]?.status === 'SUCCESS';
  check(
    currentHash ===
      (upgraded ? wasm.indexVault.hash : manifest.wasmHashes.indexVault),
    'Vault WASM is not explained by confirmed upgrade receipts; manual review required.',
  );
  const saved = checkpoint(
    paths?.checkpoint ?? `${journalPath}.snapshot.json`,
    journal,
    manifest,
    await vaultSnapshot(runner, manifest, keeper),
  );
  return { journal, runner, saved };
}

async function upgradeAndConfigure(input: {
  runner: TestnetRpc;
  manifest: ManifestV1;
  wasm: Artifacts;
  saved: Checkpoint;
  keeper: string;
  manager: string;
  specs: { vault: contract.Spec };
}): Promise<TestnetRpc> {
  const { runner, manifest, wasm, saved, keeper, manager, specs } = input;
  const env = runner.env;
  await runner.send(
    UPGRADE_VAULT_LABEL,
    env.admin,
    [
      new Contract(manifest.contracts.vault).call(
        'upgrade',
        ...specs.vault.funcArgsToScVals('upgrade', {
          new_wasm_hash: Buffer.from(wasm.indexVault.hash, 'hex'),
        }),
      ),
    ],
    true,
    true,
    { vault: manifest.contracts.vault, wasmHash: wasm.indexVault.hash },
  );
  check(
    (await deployedHash(env, manifest.contracts.vault)) ===
      wasm.indexVault.hash,
    'Vault upgrade WASM mismatch.',
  );
  const upgradedRunner = new TestnetRpc(env); // Fresh spec cache after the in-place upgrade.
  await verifyVaultConfig(upgradedRunner, manifest);
  samePublic(
    await vaultSnapshot(upgradedRunner, manifest, keeper),
    saved.before,
    'Vault upgrade changed balances/shares/original config; manual review required.',
  );
  // Encode against the NEW local spec: a cached on-chain v1 client lacks set_execution.
  await runner.send(
    SET_EXECUTION_LABEL,
    env.admin,
    [
      new Contract(manifest.contracts.vault).call(
        'set_execution',
        ...specs.vault.funcArgsToScVals('set_execution', {
          execution: executionConfig(manager, keeper),
        }),
      ),
    ],
    true,
    true,
  );
  return upgradedRunner;
}

/** Exported for offline tests; callers must hold withScriptLock (main does). */
export async function upgradeExisting(
  env: TestnetEnv,
  keeper: string,
  options: { paths?: UpgradePaths; artifacts?: Artifacts } = {},
): Promise<KeeperDeployment> {
  await assertTestnet(env.server);
  check(
    env.investor &&
      StrKey.isValidEd25519PublicKey(keeper) &&
      keeper !== env.admin.publicKey() &&
      keeper !== env.investor.publicKey() &&
      env.admin.publicKey() !== env.investor.publicKey(),
    'Upgrade requires distinct admin, investor and keeper accounts.',
  );
  const manifestPath = options.paths?.manifest ?? MANIFEST_PATH;
  const original = readFileSync(manifestPath, 'utf8');
  const manifest = loadManifest(env, manifestPath);
  const readOnly = new TestnetRpc(env);
  await verifyVaultConfig(readOnly, manifest);
  if (manifest.version === 2) {
    await verifyDeployedWasm(env, manifest);
    await verifyExecution(readOnly, manifest, keeper);
    console.log(
      `Existing v2 deployment retained: ${manifest.contracts.vault}. No transactions submitted.`,
    );
    return manifest;
  }
  const wasm = options.artifacts ?? loadWeek2Wasm();
  const specs = await prepareSpecs(wasm, env, manifest, keeper);
  const { journal, runner, saved } = await resumeUpgrade({
    env,
    manifest,
    wasm,
    keeper,
    original,
    paths: options.paths,
  });
  const manager = await uploadAndDeploy(runner, wasm, specs.constructor);
  await fundMarkets(runner, manifest, manager);
  samePublic(
    await vaultSnapshot(runner, manifest, keeper),
    saved.before,
    'Vault changed while preparing Mock SODAX; stop external activity before continuing.',
  );
  const upgradedRunner = await upgradeAndConfigure({
    runner,
    manifest,
    wasm,
    saved,
    keeper,
    manager,
    specs,
  });
  const published = buildManifest(
    manifest,
    journal,
    saved,
    wasm,
    manager,
    keeper,
  );
  await verifyDeployedWasm(env, published);
  await verifyVaultConfig(upgradedRunner, published);
  await verifyExecution(upgradedRunner, published, keeper);
  samePublic(
    await vaultSnapshot(upgradedRunner, published, keeper),
    saved.before,
    'Upgrade changed vault balances/shares/original config; manual review required.',
  );
  check(
    readFileSync(manifestPath, 'utf8') === original,
    'Public manifest changed during upgrade; refusing to overwrite it.',
  );
  writePublicJson(manifestPath, published); // Atomic, only after every confirmation/check.
  journal.complete();
  console.log(
    `In-place upgrade confirmed: ${published.contracts.vault}. Public v2 manifest written.`,
  );
  return published;
}

export async function main(args = process.argv.slice(2)): Promise<void> {
  if (args.length === 1 && args[0] === '--help') {
    console.log(
      'contracts:upgrade:testnet\nTESTNET MOCK ONLY. Upgrades the existing vault in place; --fresh is forbidden. Stop external vault activity/keeper while upgrading. Resumes the same journal; unknown hashes are never resent.',
    );
    return;
  }
  check(
    args.length === 0,
    'Usage: contracts:upgrade:testnet (no --fresh or replacement deployment permitted).',
  );
  await withScriptLock(async () => {
    const env = loadTestnetEnv(true);
    await upgradeExisting(env, loadUpgradeKeeper(env));
  });
}
if (require.main === module) void main().catch(reportFailure);

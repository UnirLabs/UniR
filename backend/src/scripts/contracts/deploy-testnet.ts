import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  Address,
  Asset,
  contract,
  Networks,
  Operation,
  scValToNative,
  StrKey,
} from '@stellar/stellar-sdk';

import { FEEDS } from './lazer-payload';
import {
  assertTestnet,
  check,
  loadTestnetEnv,
  reportFailure,
} from './testnet-env';
import type { Manifest } from './testnet-manifest';
import { loadManifest, loadWasm, verifyDeployedWasm } from './testnet-manifest';
import {
  Journal,
  MANIFEST_PATH,
  readJson,
  STATE_DIR,
  TestnetRpc,
  withScriptLock,
  writePublicJson,
} from './testnet-rpc';

async function deploy(fresh: boolean): Promise<void> {
  const env = loadTestnetEnv();
  await assertTestnet(env.server);
  const original = existsSync(MANIFEST_PATH)
    ? readFileSync(MANIFEST_PATH, 'utf8')
    : undefined;
  if (original && !fresh) {
    const manifest = loadManifest(env);
    await verifyDeployedWasm(env, manifest);
    console.log(
      `Existing deployment retained: ${manifest.contracts.vault}. Use --fresh explicitly for a new deployment (or to resume an interrupted fresh deployment).`,
    );
    return;
  }
  const wasm = loadWasm();
  const wasmHashes = {
    mockPythLazer: wasm.mockPythLazer.hash,
    indexVault: wasm.indexVault.hash,
  };
  const identity = JSON.stringify({
    network: Networks.TESTNET,
    issuer: env.admin.publicKey(),
    usdc: env.usdc,
    wasmHashes,
  });
  const journalPath = resolve(STATE_DIR, 'deploy.json');
  // --fresh never discards an incomplete journal. Its recorded hashes are reconciled first.
  const previousComplete =
    existsSync(journalPath) &&
    readJson<{ complete: boolean }>(journalPath).complete;
  const journal = new Journal(journalPath, identity, fresh && previousComplete);
  const runner = new TestnetRpc(env, journal);
  check(
    await runner.contractExists(env.usdc),
    'Configured USDC SAC is missing; scripts will not replace or mint USDC.',
  );
  check(
    (await runner.read<number>(env.usdc, 'decimals')) === 7,
    'USDC must have 7 decimals.',
  );
  // Preflight both specs before the first spend; constructor fields are read from built Rust ABI.
  const oracleSpec = await contract.Spec.fromWasm(wasm.mockPythLazer.bytes);
  const vaultSpec = await contract.Spec.fromWasm(wasm.indexVault.bytes);
  const oracleArgs = oracleSpec.funcArgsToScVals('__constructor', {
    executor: env.admin.publicKey(),
    initial_signer: undefined,
    initial_signer_expires_at: undefined,
  });
  check(
    oracleArgs.length === 3 &&
      oracleArgs[1].type === 'scvVoid' &&
      oracleArgs[2].type === 'scvVoid',
    'Mock constructor requires executor and two void Options.',
  );

  for (const [name, artifact] of Object.entries(wasm)) {
    const result = await runner.send(
      `upload-${name}`,
      env.admin,
      [Operation.uploadContractWasm({ wasm: artifact.bytes })],
      true,
    );
    check(
      result &&
        Buffer.from(scValToNative(result)).toString('hex') === artifact.hash,
      'Uploaded WASM hash did not match the local build.',
    );
  }
  const create = async (
    label: string,
    hash: string,
    args: ReturnType<typeof oracleSpec.funcArgsToScVals>,
  ): Promise<string> => {
    const result = await runner.send(
      label,
      env.admin,
      [
        Operation.createCustomContract({
          address: new Address(env.admin.publicKey()),
          wasmHash: Buffer.from(hash, 'hex'),
          salt: createHash('sha256')
            .update(`${journal.state.runId}:${label}`)
            .digest(),
          constructorArgs: args,
        }),
      ],
      true,
      true,
    );
    check(result, 'Deployment omitted contract ID.');
    const id = scValToNative(result) as string;
    check(
      StrKey.isValidContract(id),
      'Deployment returned an invalid contract ID.',
    );
    return id;
  };
  const oracle = await create(
    'deploy-mock-oracle',
    wasmHashes.mockPythLazer,
    oracleArgs,
  );
  const feeds: Manifest['feeds'] = [];
  for (const { code, feedId } of FEEDS) {
    const asset = new Asset(code, env.admin.publicKey());
    const token = asset.contractId(Networks.TESTNET);
    const label = `deploy-sac-${code}`;
    if (
      journal.state.transactions[label] ||
      !(await runner.contractExists(token))
    ) {
      const result = await runner.send(
        label,
        env.admin,
        [Operation.createStellarAssetContract({ asset })],
        true,
      );
      check(
        result && scValToNative(result) === token,
        'SAC address differs from the deterministic classic asset ID.',
      );
    }
    check(
      (await runner.read<number>(token, 'decimals')) === 7,
      'Stock SAC must have 7 decimals.',
    );
    check(
      (await runner.read<string>(token, 'admin')) === env.admin.publicKey(),
      'Stock SAC admin does not match issuer.',
    );
    feeds.push({ code, feedId, token, weightBps: 2500 });
  }
  const vault = await create(
    'deploy-index-vault',
    wasmHashes.indexVault,
    vaultSpec.funcArgsToScVals('__constructor', {
      admin: env.admin.publicKey(),
      usdc: env.usdc,
      oracle,
      constituents: feeds.map(({ token, feedId, weightBps }) => [
        token,
        feedId,
        weightBps,
      ]),
      max_price_age_secs: 300n,
      name: 'UniR US Leaders Index',
      symbol: 'uIDX',
    }),
  );
  const manifest: Manifest = {
    version: 1,
    network: 'TESTNET',
    networkPassphrase: Networks.TESTNET,
    runId: journal.state.runId,
    createdAt: new Date().toISOString(),
    mockOracle: true,
    issuer: env.admin.publicKey(),
    usdcIssuer: env.usdcIssuer,
    wasmHashes,
    contracts: { oracle, vault, usdc: env.usdc },
    feeds,
    transactions: journal.state.transactions,
  };
  await verifyDeployedWasm(env, manifest);
  check(
    Object.values(manifest.transactions).every(
      (receipt) => receipt.status === 'SUCCESS',
    ),
    'Unconfirmed deployment receipt.',
  );
  const current = existsSync(MANIFEST_PATH)
    ? readFileSync(MANIFEST_PATH, 'utf8')
    : undefined;
  check(
    current === original,
    'Manifest changed while deployment was running; refusing to overwrite it.',
  );
  if (original) {
    check(fresh, 'Existing manifest requires --fresh.');
    writePublicJson(
      resolve(STATE_DIR, `manifest-before-${journal.state.runId}.json`),
      JSON.parse(original),
    );
  }
  writePublicJson(MANIFEST_PATH, manifest);
  journal.complete();
  console.log(`Public TESTNET manifest written: ${MANIFEST_PATH}`);
}

export async function main(args = process.argv.slice(2)): Promise<void> {
  if (args.length === 1 && args[0] === '--help') {
    console.log(
      'contracts:deploy:testnet [--fresh]\nTESTNET MOCK ONLY. Default retains an existing manifest. --fresh explicitly replaces it after confirmation.',
    );
    return;
  }
  check(
    args.length === 0 || (args.length === 1 && args[0] === '--fresh'),
    'Usage: contracts:deploy:testnet [--fresh]',
  );
  await withScriptLock(() => deploy(args.includes('--fresh')));
}

if (require.main === module) void main().catch(reportFailure);

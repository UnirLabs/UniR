import { Keypair, scValToNative, StrKey } from '@stellar/stellar-sdk';

import { type KeeperDeployment } from '../../libs/soroban/keeper-deployment';
import { check, PublicError, type TestnetEnv } from './testnet-env';
import type { Manifest } from './testnet-manifest';
import { json, type TestnetRpc } from './testnet-rpc';

export const STOCK_INVENTORY = 5n * 10_000_000n;
export const UPGRADE_VAULT_LABEL = 'upgrade-vault';
export const SET_EXECUTION_LABEL = 'set-execution';

/** Return only the public account. The upgrade never signs as the keeper. */
export function loadUpgradeKeeper(
  env: TestnetEnv,
  secret = process.env.UNIR_KEEPER_SECRET_KEY,
): string {
  try {
    check(
      secret && StrKey.isValidEd25519SecretSeed(secret),
      'Invalid or missing UNIR_KEEPER_SECRET_KEY (value withheld).',
    );
    const keeper = Keypair.fromSecret(secret).publicKey();
    check(
      env.investor &&
        keeper !== env.admin.publicKey() &&
        keeper !== env.investor.publicKey() &&
        env.admin.publicKey() !== env.investor.publicKey(),
      'Upgrade requires distinct admin, investor and keeper accounts.',
    );
    return keeper;
  } catch (error) {
    if (error instanceof PublicError) throw error;
    throw new PublicError(
      'Invalid upgrade keeper configuration (value withheld).',
    );
  }
}

function canonical(value: unknown): string {
  const normalized = JSON.parse(json(value));
  const ordered = (item: any): any =>
    Array.isArray(item)
      ? item.map(ordered)
      : item && typeof item === 'object'
        ? Object.fromEntries(
            Object.keys(item)
              .sort()
              .map((key) => [key, ordered(item[key])]),
          )
        : item;
  return JSON.stringify(ordered(normalized));
}
export function samePublic(
  actual: unknown,
  expected: unknown,
  message: string,
): void {
  check(canonical(actual) === canonical(expected), message);
}
export function executionConfig(assetManager: string, keeper: string) {
  return {
    asset_manager: assetManager,
    keeper,
    reserve_bps: 1000,
    max_slippage_bps: 100,
  };
}
export async function deployedHash(
  env: TestnetEnv,
  id: string,
): Promise<string> {
  const instance = await env.server.getContractInstance(id);
  check(
    instance.executable.type === 'contractExecutableWasm',
    'Expected a WASM contract instance.',
  );
  return Buffer.from(instance.executable.wasmHash.value).toString('hex');
}
export async function verifyVaultConfig(
  runner: TestnetRpc,
  manifest: Manifest,
): Promise<void> {
  samePublic(
    await runner.read(manifest.contracts.vault, 'config'),
    {
      admin: manifest.issuer,
      usdc: manifest.contracts.usdc,
      oracle: manifest.contracts.oracle,
      max_price_age_secs: 300n,
      paused: false,
    },
    'Vault configuration differs from the approved deployment.',
  );
  samePublic(
    await runner.read(manifest.contracts.vault, 'constituents'),
    manifest.feeds.map((f) => ({
      token: f.token,
      feed_id: f.feedId,
      weight_bps: f.weightBps,
      decimals: 7,
    })),
    'Vault constituents changed; refusing upgrade.',
  );
  for (const [method, expected] of [
    ['name', 'UniR US Leaders Index'],
    ['symbol', 'uIDX'],
    ['decimals', 7],
  ] as const) {
    samePublic(
      await runner.read(manifest.contracts.vault, method),
      expected,
      'Share token metadata changed.',
    );
  }
}

export type UpgradeSnapshot = {
  config: unknown;
  constituents: unknown;
  supply: string;
  shares: { account: string; balance: string }[];
  cash: string;
  stocks: { token: string; balance: string }[];
};
export async function vaultSnapshot(
  runner: TestnetRpc,
  manifest: Manifest,
  keeper: string,
): Promise<UpgradeSnapshot> {
  const vault = manifest.contracts.vault;
  const balance = async (token: string, id: string) => {
    const value = await runner.read<bigint>(
      token,
      'balance',
      token === vault ? { account: id } : { id },
    );
    check(
      typeof value === 'bigint' && value >= 0n,
      'Invalid balance snapshot.',
    );
    return value.toString();
  };
  const supply = await runner.read<bigint>(vault, 'total_supply');
  check(typeof supply === 'bigint' && supply >= 0n, 'Invalid supply snapshot.');
  return JSON.parse(
    json({
      config: await runner.read(vault, 'config'),
      constituents: await runner.read(vault, 'constituents'),
      supply: supply.toString(),
      shares: await Promise.all(
        [manifest.issuer, runner.env.investor!.publicKey(), keeper].map(
          async (account) => ({
            account,
            balance: await balance(vault, account),
          }),
        ),
      ),
      cash: await balance(manifest.contracts.usdc, vault),
      stocks: await Promise.all(
        manifest.feeds.map(async (f) => ({
          token: f.token,
          balance: await balance(f.token, vault),
        })),
      ),
    }),
  );
}
export async function verifyMarkets(
  runner: TestnetRpc,
  manifest: Manifest,
  manager: string,
): Promise<void> {
  const instance = await runner.env.server.getContractInstance(manager);
  const configEntry = instance.storage?.find((entry) => {
    const key = scValToNative(entry.key);
    return Array.isArray(key) && key.length === 1 && key[0] === 'Config';
  });
  check(configEntry, 'Mock SODAX config is missing from instance storage.');
  samePublic(
    scValToNative(configEntry.val),
    {
      admin: manifest.issuer,
      oracle: manifest.contracts.oracle,
      max_price_age_secs: 300n,
      fee_bps: 0,
    },
    'Mock SODAX configuration changed.',
  );
  const expected = Object.fromEntries([
    [manifest.contracts.usdc, { feed_id: 0, decimals: 7 }],
    ...manifest.feeds.map((f) => [f.token, { feed_id: f.feedId, decimals: 7 }]),
  ]);
  samePublic(
    await runner.read(manager, 'markets'),
    expected,
    'Mock SODAX market registration differs from the approved basket.',
  );
}
export async function verifyExecution(
  runner: TestnetRpc,
  manifest: KeeperDeployment,
  keeper: string,
): Promise<void> {
  check(
    keeper === manifest.keeper,
    'Keeper account differs from the v2 manifest.',
  );
  samePublic(
    await runner.read(manifest.contracts.vault, 'execution_config'),
    executionConfig(manifest.contracts.mockSodax, keeper),
    'Vault execution config differs from the v2 manifest.',
  );
  await verifyMarkets(runner, manifest, manifest.contracts.mockSodax);
}

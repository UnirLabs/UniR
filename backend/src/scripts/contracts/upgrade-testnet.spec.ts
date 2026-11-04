import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';

import {
  Address,
  Asset,
  Contract,
  contract,
  Keypair,
  nativeToScVal,
  Networks,
  scValToNative,
  StrKey,
  xdr,
} from '@stellar/stellar-sdk';

import { FEEDS } from './lazer-payload';
import { PublicError, type TestnetEnv } from './testnet-env';
import { loadManifest, type ManifestV1 } from './testnet-manifest';
import {
  Journal,
  readJson,
  TestnetRpc,
  writePublicJson,
  type Receipt,
} from './testnet-rpc';
import { main, upgradeExisting, type UpgradePaths } from './upgrade-testnet';
import {
  executionConfig,
  loadUpgradeKeeper,
  SET_EXECUTION_LABEL,
  STOCK_INVENTORY,
  UPGRADE_VAULT_LABEL,
} from './upgrade-testnet-helpers';

const hash = (value: string | Buffer) =>
  createHash('sha256').update(value).digest('hex');
const id = (byte: number) => StrKey.encodeContract(Buffer.alloc(32, byte));
const directories: string[] = [];
afterEach(() => {
  jest.restoreAllMocks();
  for (const directory of directories.splice(0))
    rmSync(directory, { recursive: true, force: true });
});

function setup() {
  const directory = mkdtempSync(resolve(tmpdir(), 'unir-upgrade-offline-'));
  directories.push(directory);
  const paths: UpgradePaths = {
    manifest: resolve(directory, 'manifest.json'),
    journal: resolve(directory, 'upgrade.json'),
    checkpoint: resolve(directory, 'before.json'),
  };
  const admin = Keypair.random();
  const investor = Keypair.random();
  const keeper = Keypair.random();
  const usdcIssuer = Keypair.random().publicKey();
  const artifact = (text: string) => ({
    bytes: Buffer.from(text),
    hash: hash(text),
  });
  const artifacts = {
    mockPythLazer: artifact('oracle-old'),
    indexVault: artifact('vault-v2'),
    mockSodax: artifact('mock-sodax'),
  };
  const receipt = (label: string): Receipt => ({
    status: 'SUCCESS',
    hash: hash(label),
    url: 'https://stellar.expert/explorer/testnet/tx/' + hash(label),
    source: admin.publicKey(),
    ledger: 10,
    feeStroops: '1000',
    sourceAccountAuth: 1,
  });
  const prior: ManifestV1 = {
    version: 1,
    network: 'TESTNET',
    networkPassphrase: Networks.TESTNET,
    runId: 'original-deployment',
    createdAt: '2026-11-01T00:00:00Z',
    mockOracle: true,
    issuer: admin.publicKey(),
    usdcIssuer,
    contracts: {
      vault: id(1),
      oracle: id(2),
      usdc: new Asset('USDC', usdcIssuer).contractId(Networks.TESTNET),
    },
    wasmHashes: {
      indexVault: hash('vault-v1'),
      mockPythLazer: artifacts.mockPythLazer.hash,
    },
    feeds: FEEDS.map((f) => ({
      ...f,
      weightBps: 2500,
      token: new Asset(f.code, admin.publicKey()).contractId(Networks.TESTNET),
    })),
    transactions: Object.fromEntries(
      ['old-upload-vault', 'old-upload-oracle', 'old-vault', 'old-oracle'].map(
        (label) => [label, receipt(label)],
      ),
    ),
  };
  Object.assign(prior, {
    publicNote: 'Preserve full prior manifest, including future public fields.',
  });
  writePublicJson(paths.manifest, prior);
  const manager = id(3);
  const state = {
    vaultHash: prior.wasmHashes.indexVault,
    execution: null as unknown,
    markets: {} as Record<string, unknown>,
    inventory: {} as Record<string, bigint>,
    cash: 1n,
    crash: '',
    resolvePending: false,
    changeBalanceOnUpgrade: false,
    changedManifest: false,
  };
  const managerConfig = {
    admin: prior.issuer,
    oracle: prior.contracts.oracle,
    max_price_age_secs: 300n,
    fee_bps: 0,
  };
  const server = {
    getNetwork: jest.fn().mockResolvedValue({ passphrase: Networks.TESTNET }),
    getContractInstance: jest.fn(async (contractId: string) => ({
      executable: {
        type: 'contractExecutableWasm',
        wasmHash: {
          value: Buffer.from(
            contractId === prior.contracts.vault
              ? state.vaultHash
              : contractId === prior.contracts.oracle
                ? prior.wasmHashes.mockPythLazer
                : artifacts.mockSodax.hash,
            'hex',
          ),
        },
      },
      storage:
        contractId === manager
          ? [
              new xdr.ScMapEntry({
                key: nativeToScVal(['Config'], { type: 'symbol' }),
                val: nativeToScVal(managerConfig, {
                  type: {
                    admin: ['symbol', 'address'],
                    oracle: ['symbol', 'address'],
                    max_price_age_secs: ['symbol', 'u64'],
                    fee_bps: ['symbol', 'u32'],
                  },
                }),
              }),
            ]
          : [],
    })),
  };
  const env: TestnetEnv = {
    server: server as any,
    admin,
    investor,
    usdc: prior.contracts.usdc,
    usdcIssuer,
    rpcUrl: 'https://unused.invalid',
  };
  const encode = jest.fn((method: string, args: any) => {
    switch (method) {
      case '__constructor':
        return [
          new Address(args.admin).toScVal(),
          new Address(args.oracle).toScVal(),
          nativeToScVal(args.max_price_age_secs, { type: 'u64' }),
          nativeToScVal(args.fee_bps, { type: 'u32' }),
        ];
      case 'upgrade':
        return [nativeToScVal(args.new_wasm_hash, { type: 'bytes' })];
      case 'set_execution':
        return [
          nativeToScVal(args.execution, {
            type: {
              asset_manager: ['symbol', 'address'],
              keeper: ['symbol', 'address'],
              reserve_bps: ['symbol', 'u32'],
              max_slippage_bps: ['symbol', 'u32'],
            },
          }),
        ];
      case 'execute_swap':
        return Array.from({ length: 6 }, () =>
          nativeToScVal(1n, { type: 'i128' }),
        );
      case 'set_market':
        return [
          new Address(args.token).toScVal(),
          nativeToScVal(args.feed_id, { type: 'u32' }),
          nativeToScVal(args.decimals, { type: 'u32' }),
        ];
      case 'mint':
        return [
          new Address(args.to).toScVal(),
          nativeToScVal(args.amount, { type: 'i128' }),
        ];
      default:
        throw new Error('Unexpected ABI fixture method');
    }
  });
  jest
    .spyOn(contract.Spec, 'fromWasm')
    .mockReturnValue({ funcArgsToScVals: encode } as any);
  jest
    .spyOn(TestnetRpc.prototype, 'operation')
    .mockImplementation(async (contractId, method, args) =>
      new Contract(contractId).call(method, ...encode(method, args)),
    );
  jest
    .spyOn(TestnetRpc.prototype, 'read')
    .mockImplementation(async (contractId, method, args: any = {}) => {
      if (contractId === prior.contracts.vault) {
        switch (method) {
          case 'config':
            return {
              admin: prior.issuer,
              usdc: prior.contracts.usdc,
              oracle: prior.contracts.oracle,
              max_price_age_secs: 300n,
              paused: false,
            } as any;
          case 'constituents':
            return prior.feeds.map((f) => ({
              token: f.token,
              feed_id: f.feedId,
              weight_bps: f.weightBps,
              decimals: 7,
            })) as any;
          case 'name':
            return 'UniR US Leaders Index' as any;
          case 'symbol':
            return 'uIDX' as any;
          case 'decimals':
            return 7 as any;
          case 'total_supply':
            return 21n as any;
          case 'balance':
            expect(args).toEqual({ account: expect.any(String) });
            return 7n as any;
          case 'execution_config':
            return state.execution as any;
        }
      }
      if (method === 'admin') return prior.issuer as any;
      if (method === 'balance') {
        expect(args).toEqual({ id: expect.any(String) });
        return (contractId === prior.contracts.usdc ? state.cash : 1n) as any;
      }
      if (method === 'markets') return state.markets as any;
      if (method === 'inventory')
        return (state.inventory[args.token] ?? 0n) as any;
      throw new Error('Unexpected read fixture method');
    });
  const fresh: {
    label: string;
    operation: xdr.Operation;
    requireAuth: boolean;
  }[] = [];
  const returned = (label: string) =>
    label === 'deploy-mock-sodax'
      ? new Address(manager).toScVal()
      : label.startsWith('upgrade-upload-')
        ? nativeToScVal(
            Buffer.from(
              artifacts[label.replace('upgrade-upload-', '')].hash,
              'hex',
            ),
            { type: 'bytes' },
          )
        : nativeToScVal(null);
  const send = jest
    .spyOn(TestnetRpc.prototype, 'send')
    .mockImplementation(async function (
      label,
      signer,
      operations,
      _soroban,
      requireAuth = false,
    ) {
      const journal = this.journal as Journal;
      const recorded = journal.state.transactions[label];
      if (recorded) {
        if (recorded.status === 'PENDING') {
          if (!state.resolvePending)
            throw new PublicError('Recorded hash unresolved; never resend.');
          Object.assign(recorded, {
            status: 'SUCCESS',
            ledger: 200,
            returnValueXdr: returned(label).toXDR('base64'),
          });
          journal.flush();
        }
        return returned(label);
      }
      expect(existsSync(paths.checkpoint)).toBe(true);
      expect(readJson<ManifestV1>(paths.manifest).version).toBe(1);
      expect(signer.publicKey()).toBe(admin.publicKey());
      journal.state.transactions[label] = {
        ...receipt(label),
        status: 'PENDING',
        sourceAccountAuth: requireAuth ? 1 : 0,
        ledger: undefined,
      };
      journal.flush();
      fresh.push({ label, operation: operations[0], requireAuth });
      if (label === UPGRADE_VAULT_LABEL) {
        state.vaultHash = artifacts.indexVault.hash;
        if (state.changeBalanceOnUpgrade) state.cash++;
      }
      if (operations[0].body.type === 'invokeHostFunction') {
        const func = operations[0].body.value.hostFunction;
        if (func.type === 'hostFunctionTypeInvokeContract') {
          const args = func.value.args.map(scValToNative);
          if (label.startsWith('market-'))
            state.markets[args[0]] = { feed_id: args[1], decimals: args[2] };
          if (label.startsWith('inventory-')) {
            expect(args[0]).toBe(manager);
            state.inventory[
              Address.fromScAddress(func.value.contractAddress).toString()
            ] = args[1];
          }
          if (label === SET_EXECUTION_LABEL) state.execution = args[0];
        }
      }
      if (label === SET_EXECUTION_LABEL && state.changedManifest)
        writePublicJson(paths.manifest, {
          ...prior,
          publicNote: 'Externally changed during upgrade.',
        });
      if (label === state.crash)
        throw new PublicError(
          'Interrupted after broadcast; outcome unresolved.',
        );
      Object.assign(journal.state.transactions[label], {
        status: 'SUCCESS',
        ledger: 200 + fresh.length,
        returnValueXdr: returned(label).toXDR('base64'),
      });
      journal.flush();
      return returned(label);
    });
  jest.spyOn(console, 'log').mockImplementation();
  const run = () =>
    upgradeExisting(env, keeper.publicKey(), { paths, artifacts });
  return {
    env,
    keeper,
    prior,
    paths,
    artifacts,
    manager,
    state,
    server,
    encode,
    fresh,
    send,
    run,
    managerConfig,
  };
}

describe('in-place upgrade orchestration (offline)', () => {
  it('retains the v1 loader contract and rejects incomplete v2 receipts', async () => {
    const s = setup();
    expect(loadManifest(s.env, s.paths.manifest)).toEqual(s.prior);
    const completed = JSON.parse(JSON.stringify(await s.run()));
    completed.upgrades[0].transactions[SET_EXECUTION_LABEL].status = 'PENDING';
    writePublicJson(s.paths.manifest, completed);
    expect(() => loadManifest(s.env, s.paths.manifest)).toThrow('SUCCESS');
  });
  it('does not overwrite a manifest that changed during the upgrade', async () => {
    const s = setup();
    s.state.changedManifest = true;
    await expect(s.run()).rejects.toThrow('changed during upgrade');
    expect(readJson<ManifestV1>(s.paths.manifest).version).toBe(1);
    expect(readFileSync(s.paths.manifest, 'utf8')).toContain(
      'Externally changed',
    );
  });
  it('upgrades the same vault, seeds stock only, preserves full v1 and publishes confirmed v2 atomically', async () => {
    const s = setup();
    const result = await s.run();
    expect(result.version).toBe(2);
    expect(result.contracts.vault).toBe(s.prior.contracts.vault);
    expect(result.contracts.oracle).toBe(s.prior.contracts.oracle);
    expect(result.contracts.usdc).toBe(s.prior.contracts.usdc);
    expect(result.history).toEqual([s.prior]);
    expect(result.transactions).toMatchObject(s.prior.transactions);
    expect(result.executionStartLedger).toBe(
      result.upgrades[0].transactions[SET_EXECUTION_LABEL].ledger,
    );
    expect(s.state.inventory[s.prior.contracts.usdc]).toBeUndefined();
    for (const feed of s.prior.feeds)
      expect(s.state.inventory[feed.token]).toBe(STOCK_INVENTORY);
    expect(s.state.markets[s.prior.contracts.usdc]).toEqual({
      feed_id: 0,
      decimals: 7,
    });
    expect(s.state.execution).toEqual(
      executionConfig(s.manager, s.keeper.publicKey()),
    );
    expect(s.fresh).toHaveLength(14);
    expect(
      s.fresh.every(
        (call) =>
          call.requireAuth === !call.label.startsWith('upgrade-upload-'),
      ),
    ).toBe(true);
    expect(s.encode).toHaveBeenCalledWith('__constructor', {
      admin: s.prior.issuer,
      oracle: s.prior.contracts.oracle,
      max_price_age_secs: 300n,
      fee_bps: 0,
    });
    expect(s.encode).toHaveBeenCalledWith('set_execution', {
      execution: executionConfig(s.manager, s.keeper.publicKey()),
    });
    expect(readJson<{ complete: boolean }>(s.paths.journal).complete).toBe(
      true,
    );
    expect(loadManifest(s.env, s.paths.manifest)).toEqual(result);
  });
  it('resumes after vault hash changed but public manifest is still v1, never redeploying or minting again', async () => {
    const s = setup();
    s.state.crash = UPGRADE_VAULT_LABEL;
    await expect(s.run()).rejects.toThrow('Interrupted');
    expect(s.state.vaultHash).toBe(s.artifacts.indexVault.hash);
    expect(readJson<ManifestV1>(s.paths.manifest).version).toBe(1);
    const before = s.fresh.map((call) => call.label);
    s.state.crash = '';
    s.state.resolvePending = true;
    const result = await s.run();
    expect(result.version).toBe(2);
    expect(s.fresh.map((call) => call.label)).toEqual([
      ...before,
      SET_EXECUTION_LABEL,
    ]);
    const deploy = s.fresh.find((call) => call.label === 'deploy-mock-sodax')
      .operation.body;
    expect(deploy.type).toBe('invokeHostFunction');
    if (
      deploy.type !== 'invokeHostFunction' ||
      deploy.value.hostFunction.type !== 'hostFunctionTypeCreateContractV2'
    )
      throw new Error('Invalid create operation');
    const preimage = deploy.value.hostFunction.value.contractIdPreimage;
    if (preimage.type !== 'contractIdPreimageFromAddress')
      throw new Error('Invalid preimage');
    const journal = readJson<{ runId: string }>(s.paths.journal);
    expect(Buffer.from(preimage.value.salt.value).toString('hex')).toBe(
      hash(`${journal.runId}:deploy-mock-sodax`),
    );
  });
  it('never submits any new transaction while a recorded hash is unknown', async () => {
    const s = setup();
    s.state.crash = UPGRADE_VAULT_LABEL;
    await expect(s.run()).rejects.toThrow('Interrupted');
    const count = s.fresh.length;
    await expect(s.run()).rejects.toThrow('unresolved');
    expect(s.fresh).toHaveLength(count);
    expect(readJson<ManifestV1>(s.paths.manifest).version).toBe(1);
  });
  it('also resumes after set_execution, and a completed v2 invocation is read-only with no build requirement', async () => {
    const s = setup();
    s.state.crash = SET_EXECUTION_LABEL;
    await expect(s.run()).rejects.toThrow('Interrupted');
    const count = s.fresh.length;
    s.state.resolvePending = true;
    s.state.crash = '';
    const result = await s.run();
    expect(s.fresh).toHaveLength(count);
    const original = readFileSync(s.paths.manifest, 'utf8');
    await expect(
      upgradeExisting(s.env, s.keeper.publicKey(), { paths: s.paths }),
    ).resolves.toEqual(result);
    expect(readFileSync(s.paths.manifest, 'utf8')).toBe(original);
    expect(s.fresh).toHaveLength(count);
  });
  it('stops unexplained/out-of-band upgrades, altered oracle builds and changed balances without publishing', async () => {
    const s = setup();
    s.state.vaultHash = s.artifacts.indexVault.hash;
    await expect(s.run()).rejects.toThrow('not explained');
    expect(s.fresh).toHaveLength(0);
    s.state.vaultHash = s.prior.wasmHashes.indexVault;
    s.state.changeBalanceOnUpgrade = true;
    await expect(s.run()).rejects.toThrow('changed balances');
    expect(readJson<ManifestV1>(s.paths.manifest).version).toBe(1);
    expect(s.fresh.some((call) => call.label === SET_EXECUTION_LABEL)).toBe(
      false,
    );
  });
  it('refuses to adopt a missing checkpoint or an altered snapshot on restart', async () => {
    const s = setup();
    s.state.crash = UPGRADE_VAULT_LABEL;
    await expect(s.run()).rejects.toThrow();
    s.state.resolvePending = true;
    s.state.crash = '';
    s.state.cash++;
    const count = s.fresh.length;
    await expect(s.run()).rejects.toThrow('changed since');
    s.state.cash--;
    rmSync(s.paths.checkpoint);
    await expect(s.run()).rejects.toThrow('Missing pre-send');
    expect(s.fresh).toHaveLength(count);
  });
  it('rejects PUBLIC network and a mutated constructor/oracle build before any submission', async () => {
    const s = setup();
    s.server.getNetwork.mockResolvedValue({ passphrase: Networks.PUBLIC });
    await expect(s.run()).rejects.toThrow('TESTNET');
    expect(s.fresh).toHaveLength(0);
    s.server.getNetwork.mockResolvedValue({ passphrase: Networks.TESTNET });
    s.artifacts.mockPythLazer.bytes = Buffer.from('changed');
    s.artifacts.mockPythLazer.hash = hash('changed');
    await expect(s.run()).rejects.toThrow('existing oracle');
    expect(s.fresh).toHaveLength(0);
  });
});

describe('upgrade key and CLI boundaries', () => {
  it('rejects --fresh/unknown flags before loading environment or touching a network', async () => {
    await expect(main(['--fresh'])).rejects.toThrow('no --fresh');
    await expect(main(['--replace'])).rejects.toThrow('no --fresh');
    jest.spyOn(console, 'log').mockImplementation();
    await expect(main(['--help'])).resolves.toBeUndefined();
  });
  it('returns only a distinct public keeper, with invalid secret values withheld', () => {
    const admin = Keypair.random();
    const investor = Keypair.random();
    const keeper = Keypair.random();
    const env = { admin, investor } as TestnetEnv;
    expect(loadUpgradeKeeper(env, keeper.secret())).toBe(keeper.publicKey());
    expect(() => loadUpgradeKeeper(env, admin.secret())).toThrow('distinct');
    expect(() => loadUpgradeKeeper(env, investor.secret())).toThrow('distinct');
    expect(() => loadUpgradeKeeper(env, 'PRIVATE_INVALID_KEY')).toThrow(
      'withheld',
    );
  });
  it('makes journal-less read clients unable to submit', async () => {
    const admin = Keypair.random();
    const sign = jest.spyOn(admin, 'sign');
    await expect(
      new TestnetRpc({ admin } as TestnetEnv).send(
        'unexpected',
        admin,
        [],
        false,
      ),
    ).rejects.toThrow('Read-only');
    expect(sign).not.toHaveBeenCalled();
  });
});

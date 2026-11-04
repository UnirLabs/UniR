import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

import type { Transaction } from '@stellar/stellar-sdk';
import {
  Account,
  Address,
  Asset,
  Contract,
  Keypair,
  nativeToScVal,
  Networks,
  Operation,
  rpc,
  SorobanDataBuilder,
  xdr,
} from '@stellar/stellar-sdk';

import type { TestnetEnv } from './testnet-env';
import {
  assertTestnet,
  currentTimestampUs,
  loadTestnetEnv,
  PublicError,
  reportFailure,
  testnetCallFeeCap,
} from './testnet-env';
import type { Receipt } from './testnet-rpc';
import {
  Journal,
  readJson,
  simulationError,
  STATE_DIR,
  TestnetRpc,
  VaultSimulationError,
} from './testnet-rpc';

const issuer = 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5';
const usdc = new Asset('USDC', issuer).contractId(Networks.TESTNET);

describe('testnet-only safety boundary (no network)', () => {
  const originalEnv = process.env;
  beforeEach(() => {
    process.env = {
      STELLAR_NETWORK: 'TESTNET',
      STELLAR_NETWORK_PASSPHRASE: Networks.TESTNET,
      STELLAR_RPC_URL: 'https://soroban-testnet.stellar.org',
      STELLAR_USDC_CODE: 'USDC',
      STELLAR_USDC_ISSUER: issuer,
      STELLAR_USDC_CONTRACT_ID: usdc,
      UNIR_ADMIN_SECRET_KEY: Keypair.random().secret(),
      UNIR_INVESTOR_SECRET_KEY: Keypair.random().secret(),
    };
  });
  afterEach(() => {
    process.env = originalEnv;
    jest.restoreAllMocks();
  });

  it('allows only an explicit bounded TESTNET per-process smoke fee override', () => {
    expect(testnetCallFeeCap()).toBe(10000000n);
    process.env.UNIR_TESTNET_MAX_CALL_FEE_STROOPS = '100000000';
    expect(testnetCallFeeCap()).toBe(100000000n);
    process.env.UNIR_TESTNET_MAX_CALL_FEE_STROOPS = '100000001';
    expect(() => testnetCallFeeCap()).toThrow('10 XLM');
    process.env.UNIR_TESTNET_MAX_CALL_FEE_STROOPS = '-1';
    expect(() => testnetCallFeeCap()).toThrow('Invalid');
    process.env.UNIR_TESTNET_MAX_CALL_FEE_STROOPS = '100000000';
    process.env.STELLAR_NETWORK = 'PUBLIC';
    expect(() => testnetCallFeeCap()).toThrow('TESTNET');
  });
  it('accepts the exact TESTNET configuration without bootstrapping Nest', () => {
    expect(loadTestnetEnv(true).usdc).toBe(usdc);
  });
  it.each([
    ['STELLAR_NETWORK', 'PUBLIC'],
    ['STELLAR_NETWORK_PASSPHRASE', Networks.PUBLIC],
    ['STELLAR_RPC_URL', 'http://localhost:8000'],
    ['STELLAR_RPC_URL', 'https://user:password@example.org'],
    ['UNIR_ADMIN_SECRET_KEY', ''],
    ['UNIR_INVESTOR_SECRET_KEY', 'invalid'],
    ['STELLAR_USDC_CODE', 'FAKE'],
    [
      'STELLAR_USDC_CONTRACT_ID',
      new Contract(usdc).contractId().replace(/^C/, 'G'),
    ],
  ])('rejects unsafe %s configuration', (key, value) => {
    process.env[key] = value;
    expect(() => loadTestnetEnv(true)).toThrow(PublicError);
  });
  it('rejects a different RPC passphrase before signing', async () => {
    const server = {
      getNetwork: jest.fn().mockResolvedValue({ passphrase: Networks.PUBLIC }),
    } as unknown as rpc.Server;
    await expect(assertTestnet(server)).rejects.toThrow('not TESTNET');
  });
  it('does not print raw SDK errors, stack traces, URLs or seeds', () => {
    const log = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    const previousCode = process.exitCode;
    reportFailure(new Error('provider URL and credentials must stay private'));
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining('details withheld'),
    );
    reportFailure(
      new PublicError(`redact ${process.env.UNIR_ADMIN_SECRET_KEY}`),
    );
    expect(log).toHaveBeenLastCalledWith('redact [REDACTED]');
    process.exitCode = previousCode;
  });
  it('generates microseconds from current ledger/wall time and rejects stale RPC clocks', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(1800000000000);
    const server = {
      getLatestLedger: jest.fn().mockResolvedValue({ closeTime: '1799999995' }),
    } as unknown as rpc.Server;
    expect(await currentTimestampUs(server)).toBe(1800000000000000n);
    (server.getLatestLedger as jest.Mock).mockResolvedValue({
      closeTime: '1799999000',
    });
    await expect(currentTimestampUs(server)).rejects.toThrow('45 seconds');
  });
  it.each([7, 9, 11, 12])(
    'classifies only the exact root contract error #%s',
    (code) => {
      const error = simulationError(
        `HostError: Error(Contract, #${code})\nDiagnostic events omitted`,
      );
      expect(error).toBeInstanceOf(VaultSimulationError);
      expect((error as VaultSimulationError).code).toBe(code);
      expect(
        simulationError(`HTTP failure; nested Error(Contract, #${code})`),
      ).not.toBeInstanceOf(VaultSimulationError);
      expect(
        simulationError(
          `HostError: Error(Auth, InvalidAction)\nError(Contract, #${code})`,
        ),
      ).not.toBeInstanceOf(VaultSimulationError);
    },
  );
});

describe('journaled RPC transactions (mocked RPC, actual SDK construction/signing)', () => {
  let directory: string;
  let journal: Journal;
  let env: TestnetEnv;
  let server: {
    getAccount: jest.Mock;
    getNetwork: jest.Mock;
    sendTransaction: jest.Mock;
    getTransaction: jest.Mock;
    simulateTransaction: jest.Mock;
  };
  beforeEach(() => {
    mkdirSync(STATE_DIR, { recursive: true });
    directory = mkdtempSync(resolve(STATE_DIR, 'offline-test-'));
    journal = new Journal(resolve(directory, 'journal.json'), 'offline-only');
    const admin = Keypair.random();
    server = {
      getAccount: jest
        .fn()
        .mockResolvedValue(new Account(admin.publicKey(), '1')),
      getNetwork: jest.fn().mockResolvedValue({ passphrase: Networks.TESTNET }),
      sendTransaction: jest
        .fn()
        .mockImplementation(async (tx: Transaction) => ({
          status: 'PENDING',
          hash: Buffer.from(tx.hash()).toString('hex'),
        })),
      getTransaction: jest
        .fn()
        .mockResolvedValue({ status: 'SUCCESS', ledger: 123 }),
      simulateTransaction: jest.fn(),
    };
    env = {
      server: server as unknown as rpc.Server,
      rpcUrl: 'https://unused.invalid',
      admin,
      usdc,
      usdcIssuer: issuer,
    };
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
  });
  afterEach(() => {
    jest.restoreAllMocks();
    rmSync(directory, { recursive: true, force: true });
  });

  const operation = () =>
    Operation.changeTrust({ asset: new Asset('USDC', issuer), limit: '1000' });
  const sorobanOperation = () =>
    new Contract(usdc).call('balance', new Address(issuer).toScVal());
  const successSimulation = (
    fee = '1000',
    auth: xdr.SorobanAuthorizationEntry[] = [],
  ) => ({
    _parsed: true,
    id: 'offline',
    latestLedger: 1,
    events: [],
    minResourceFee: fee,
    transactionData: new SorobanDataBuilder().setResourceFee(fee),
    result: { auth, retval: nativeToScVal(0n, { type: 'i128' }) },
  });

  it('persists the signed hash before send, verifies source signature, then polls SUCCESS', async () => {
    let persisted: Receipt;
    server.sendTransaction.mockImplementation(async (tx: Transaction) => {
      persisted = readJson<{ transactions: Record<string, Receipt> }>(
        journal.path,
      ).transactions.test;
      return {
        status: 'PENDING',
        hash: Buffer.from(tx.hash()).toString('hex'),
      };
    });
    const runner = new TestnetRpc(env, journal);
    await runner.send('test', env.admin, [operation()], false);
    const tx = server.sendTransaction.mock.calls[0][0] as Transaction;
    expect(persisted.hash).toBe(Buffer.from(tx.hash()).toString('hex'));
    expect(persisted.hash).toMatch(/^[a-f0-9]{64}$/);
    expect(persisted.status).toBe('PENDING');
    expect(tx.source).toBe(env.admin.publicKey());
    expect(env.admin.verify(tx.hash(), tx.signatures[0].signature)).toBe(true);
    expect(
      Number(tx.timeBounds.maxTime) - Math.floor(Date.now() / 1000),
    ).toBeLessThanOrEqual(120);
    expect(journal.state.transactions.test.status).toBe('SUCCESS');
    expect(server.getTransaction).toHaveBeenCalledWith(
      journal.state.transactions.test.hash,
    );
    await runner.send('test', env.admin, [operation()], false);
    expect(server.sendTransaction).toHaveBeenCalledTimes(1);
  });
  it('checks the RPC network before signing/submitting', async () => {
    server.getNetwork.mockResolvedValue({ passphrase: Networks.PUBLIC });
    const sign = jest.spyOn(env.admin, 'sign');
    await expect(
      new TestnetRpc(env, journal).send(
        'test',
        env.admin,
        [operation()],
        false,
      ),
    ).rejects.toThrow('not TESTNET');
    expect(sign).not.toHaveBeenCalled();
    expect(server.sendTransaction).not.toHaveBeenCalled();
  });
  it('rejects prepared resource fees above the hard ceiling', async () => {
    server.simulateTransaction.mockResolvedValue(successSimulation('10000001'));
    await expect(
      new TestnetRpc(env, journal).send(
        'test',
        env.admin,
        [sorobanOperation()],
        true,
      ),
    ).rejects.toThrow('fee cap');
    expect(server.sendTransaction).not.toHaveBeenCalled();
  });
  it('allows WASM upload rent above 1 XLM but below its separate 5 XLM cap', async () => {
    server.simulateTransaction.mockResolvedValue(successSimulation('23033881'));
    await new TestnetRpc(env, journal).send(
      'upload',
      env.admin,
      [Operation.uploadContractWasm({ wasm: Buffer.alloc(1) })],
      true,
    );
    expect(server.sendTransaction).toHaveBeenCalledTimes(1);
    expect(journal.state.transactions.upload.status).toBe('SUCCESS');
  });
  it('rejects WASM upload rent above 5 XLM without signing or submitting', async () => {
    server.simulateTransaction.mockResolvedValue(successSimulation('50000001'));
    const sign = jest.spyOn(env.admin, 'sign');
    await expect(
      new TestnetRpc(env, journal).send(
        'upload',
        env.admin,
        [Operation.uploadContractWasm({ wasm: Buffer.alloc(1) })],
        true,
      ),
    ).rejects.toThrow('5 XLM fee cap');
    expect(sign).not.toHaveBeenCalled();
    expect(server.sendTransaction).not.toHaveBeenCalled();
  });
  it('binds the approved 10-XLM upgrade rent cap to the exact vault and WASM only', async () => {
    const wasmHash = '01'.repeat(32);
    const args = [
      nativeToScVal(Buffer.from(wasmHash, 'hex'), { type: 'bytes' }),
    ];
    const op = new Contract(usdc).call('upgrade', ...args);
    const auth = new xdr.SorobanAuthorizationEntry({
      credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
      rootInvocation: new xdr.SorobanAuthorizedInvocation({
        function:
          xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
            new xdr.InvokeContractArgs({
              contractAddress: new Address(usdc).toScAddress(),
              functionName: 'upgrade',
              args,
            }),
          ),
        subInvocations: [],
      }),
    });
    const runner = new TestnetRpc(env, journal);
    server.simulateTransaction.mockResolvedValue(
      successSimulation('84500000', [auth]),
    );
    await expect(
      runner.send('upgrade-vault', env.admin, [op], true, true),
    ).rejects.toThrow('1 XLM fee cap');
    await expect(
      runner.send('upgrade-vault', env.admin, [op], true, true, {
        vault: usdc,
        wasmHash: '02'.repeat(32),
      }),
    ).rejects.toThrow('mismatch');
    await expect(
      runner.send(
        'upgrade-vault',
        env.admin,
        [sorobanOperation()],
        true,
        true,
        { vault: usdc, wasmHash },
      ),
    ).rejects.toThrow('mismatch');
    server.simulateTransaction.mockResolvedValue(
      successSimulation('100000001', [auth]),
    );
    await expect(
      runner.send('upgrade-vault', env.admin, [op], true, true, {
        vault: usdc,
        wasmHash,
      }),
    ).rejects.toThrow('10 XLM fee cap');
    expect(server.sendTransaction).not.toHaveBeenCalled();
    server.simulateTransaction.mockResolvedValue(
      successSimulation('84500000', [auth]),
    );
    await runner.send('upgrade-vault', env.admin, [op], true, true, {
      vault: usdc,
      wasmHash,
    });
    expect(server.sendTransaction).toHaveBeenCalledTimes(1);
    expect(journal.state.transactions['upgrade-vault'].status).toBe('SUCCESS');
  });
  it('requires source-account auth for mutating invocations', async () => {
    server.simulateTransaction.mockResolvedValue(successSimulation());
    await expect(
      new TestnetRpc(env, journal).send(
        'test',
        env.admin,
        [sorobanOperation()],
        true,
        true,
      ),
    ).rejects.toThrow('not recorded');
    const foreignAuth = {
      credentials: { type: 'sorobanCredentialsAddress' },
    } as xdr.SorobanAuthorizationEntry;
    server.simulateTransaction.mockResolvedValue(
      successSimulation('1000', [foreignAuth]),
    );
    await expect(
      new TestnetRpc(env, journal).send(
        'test',
        env.admin,
        [sorobanOperation()],
        true,
      ),
    ).rejects.toThrow('Non-source-account');
    expect(server.sendTransaction).not.toHaveBeenCalled();
  });
  it('prepares and confirms source-account Soroban auth without address signatures', async () => {
    const auth = new xdr.SorobanAuthorizationEntry({
      credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
      rootInvocation: new xdr.SorobanAuthorizedInvocation({
        function:
          xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
            new xdr.InvokeContractArgs({
              contractAddress: new Address(usdc).toScAddress(),
              functionName: 'balance',
              args: [new Address(issuer).toScVal()],
            }),
          ),
        subInvocations: [],
      }),
    });
    server.simulateTransaction.mockResolvedValue(
      successSimulation('1000', [auth]),
    );
    await new TestnetRpc(env, journal).send(
      'test',
      env.admin,
      [sorobanOperation()],
      true,
      true,
    );
    expect(journal.state.transactions.test.sourceAccountAuth).toBe(1);
    expect(journal.state.transactions.test.status).toBe('SUCCESS');
  });
  it('polls the original hash after an ambiguous send exception, never resubmits', async () => {
    server.sendTransaction.mockRejectedValue(
      new Error('transport error, withheld'),
    );
    await new TestnetRpc(env, journal).send(
      'test',
      env.admin,
      [operation()],
      false,
    );
    expect(journal.state.transactions.test.status).toBe('SUCCESS');
    expect(server.sendTransaction).toHaveBeenCalledTimes(1);
  });
  it('stops on FAILED without automatic replacements', async () => {
    server.getTransaction.mockResolvedValue({ status: 'FAILED', ledger: 123 });
    const runner = new TestnetRpc(env, journal);
    await expect(
      runner.send('test', env.admin, [operation()], false),
    ).rejects.toThrow('FAILED');
    await expect(
      runner.send('test', env.admin, [operation()], false),
    ).rejects.toThrow('previously FAILED');
    expect(server.sendTransaction).toHaveBeenCalledTimes(1);
  });
  it('retains unresolved hashes across reruns and refuses a fresh journal', async () => {
    journal.state.transactions.test = {
      hash: 'a'.repeat(64),
      url: 'https://stellar.expert/explorer/testnet/tx/' + 'a'.repeat(64),
      source: env.admin.publicKey(),
      status: 'PENDING',
      sourceAccountAuth: 0,
      feeStroops: '100',
    };
    journal.flush();
    const clock = jest
      .spyOn(Date, 'now')
      .mockReturnValueOnce(0)
      .mockReturnValue(150001);
    await expect(
      new TestnetRpc(env, journal).send(
        'test',
        env.admin,
        [operation()],
        false,
      ),
    ).rejects.toThrow('unresolved');
    expect(server.sendTransaction).not.toHaveBeenCalled();
    expect(() => new Journal(journal.path, 'offline-only', true)).toThrow(
      'incomplete',
    );
    clock.mockRestore();
    const resumed = new Journal(journal.path, 'offline-only');
    await new TestnetRpc(env, resumed).send(
      'test',
      env.admin,
      [operation()],
      false,
    );
    expect(resumed.state.transactions.test.status).toBe('SUCCESS');
    expect(server.getTransaction).toHaveBeenCalledWith('a'.repeat(64));
    expect(server.sendTransaction).not.toHaveBeenCalled();
  });
});

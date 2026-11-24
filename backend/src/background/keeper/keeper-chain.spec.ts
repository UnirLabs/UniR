import {
  Account,
  nativeToScVal,
  Networks,
  rpc,
  scValToNative,
  SorobanDataBuilder,
  Transaction,
  xdr,
} from '@stellar/stellar-sdk';

import { MarketPriceService } from '@/libs/market-price/market-price.service';
import { currentTimestampUs } from '@/libs/soroban/testnet-safety';

import { KeeperChain, matchesRecord } from './keeper-chain';
import { fixture } from './keeper-test-fixtures';

function setup() {
  const f = fixture();
  const chain = new KeeperChain(f.config);
  const verify = jest
    .spyOn(chain, 'verify')
    .mockResolvedValue({ reserveBps: 1000, slippageBps: 100 });
  const network = jest
    .spyOn(chain.server, 'getNetwork')
    .mockResolvedValue({ passphrase: Networks.TESTNET } as any);
  const ledger = jest.spyOn(chain.server, 'getLatestLedger').mockImplementation(
    async () =>
      ({
        sequence: 110,
        closeTime: String(Math.floor(Date.now() / 1000)),
      }) as any,
  );
  jest
    .spyOn(chain.server, 'getAccount')
    .mockImplementation(async () => new Account(f.manifest.keeper, '10'));
  let fee = '1000';
  let mode = 'source';
  const simulate = jest
    .spyOn(chain.server, 'simulateTransaction')
    .mockImplementation(async (tx) => {
      const operation = (tx as Transaction).operations[0];
      if (
        operation.type !== 'invokeHostFunction' ||
        operation.func.type !== 'hostFunctionTypeInvokeContract'
      )
        throw new Error('bad fixture operation');
      const auth = new xdr.SorobanAuthorizationEntry({
        credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
        rootInvocation: new xdr.SorobanAuthorizedInvocation({
          function:
            xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
              operation.func.value,
            ),
          subInvocations: [],
        }),
      });
      return {
        _parsed: true,
        id: 'sim',
        latestLedger: 110,
        events: [],
        minResourceFee: fee,
        transactionData: new SorobanDataBuilder().setResourceFee(fee),
        result: {
          retval: nativeToScVal(22500n, { type: 'i128' }),
          auth:
            mode === 'none'
              ? []
              : mode === 'address'
                ? [
                    {
                      credentials: { type: 'sorobanCredentialsAddress' },
                    } as any,
                  ]
                : [auth],
        },
      };
    });
  return {
    ...f,
    chain,
    verify,
    network,
    ledger,
    simulate,
    fee: (value: string) => (fee = value),
    mode: (value: string) => (mode = value),
  };
}

describe('SDK keeper source-account signing', () => {
  it('signs an actual TESTNET transaction with exactly the six execute_swap args and source auth', async () => {
    const s = setup();
    const { tx, validUntil, submissionLedger } = await s.chain.prepare(
      s.intent,
    );
    expect(s.key.verify(tx.hash(), tx.signatures[0].signature)).toBe(true);
    expect(tx.networkPassphrase).toBe(Networks.TESTNET);
    expect(tx.source).toBe(s.manifest.keeper);
    expect(submissionLedger).toBe('110');
    expect(Number(validUntil)).toBeGreaterThan(Date.now() / 1000);
    const op = tx.operations[0];
    if (
      op.type !== 'invokeHostFunction' ||
      op.func.type !== 'hostFunctionTypeInvokeContract'
    )
      throw new Error('wrong ABI');
    expect(op.func.value.args).toHaveLength(6);
    expect(op.auth?.[0].credentials.type).toBe(
      'sorobanCredentialsSourceAccount',
    );
    expect(s.network).toHaveBeenCalled();
    s.intent.txHash = Buffer.from(tx.hash()).toString('hex');
    const record = {
      token_in: s.intent.tokenIn,
      token_out: s.intent.tokenOut,
      amount_in: BigInt(s.intent.amountIn),
      amount_out: 22500n,
      ledger: 111,
    };
    const response = {
      txHash: s.intent.txHash,
      envelopeXdr: tx.toEnvelope(),
      feeBump: false,
      resultXdr: new xdr.TransactionResult({
        feeCharged: 1000n,
        result: xdr.TransactionResultResult.txSuccess([]),
        ext: xdr.TransactionResultExt.v0(),
      }),
      returnValue: nativeToScVal(22500n, { type: 'i128' }),
      ledger: 111,
    } as rpc.Api.GetSuccessfulTransactionResponse;
    expect(s.chain.receiptMatches(s.intent, response, record)).toBe(true);
    expect(
      s.chain.receiptMatches(
        s.intent,
        { ...response, txHash: 'a'.repeat(64) },
        record,
      ),
    ).toBe(false);
    expect(
      s.chain.receiptMatches(s.intent, { ...response, ledger: 112 }, record),
    ).toBe(false);
    expect(
      s.chain.receiptMatches(
        s.intent,
        { ...response, returnValue: nativeToScVal(1n, { type: 'i128' }) },
        record,
      ),
    ).toBe(false);
    expect(
      matchesRecord(s.intent, { ...record, token_out: s.intent.tokenIn }),
    ).toBe(false);
    expect(matchesRecord(s.intent, { ...record, amount_out: 1n })).toBe(false);
  });
  it('refuses fee excess, missing or address auth, PUBLIC network and nonpositive minima', async () => {
    const s = setup();
    s.fee('10000001');
    await expect(s.chain.prepare(s.intent)).rejects.toThrow('fee ceiling');
    s.fee('1000');
    s.mode('none');
    await expect(s.chain.prepare(s.intent)).rejects.toThrow('source-account');
    s.mode('address');
    await expect(s.chain.prepare(s.intent)).rejects.toThrow('source-account');
    s.mode('source');
    s.network.mockResolvedValue({ passphrase: Networks.PUBLIC } as any);
    await expect(s.chain.prepare(s.intent)).rejects.toThrow('TESTNET');
    s.intent.minOut = '0';
    await expect(s.chain.prepare(s.intent)).rejects.toThrow('minimum');
  });
  it('applies the explicitly configured keeper cap to the total fee, without changing the RPC network gate', async () => {
    const originalEnv = process.env;
    try {
      process.env = {
        ...originalEnv,
        STELLAR_NETWORK: 'TESTNET',
        STELLAR_NETWORK_PASSPHRASE: Networks.TESTNET,
        KEEPER_TESTNET_MAX_SWAP_FEE_STROOPS: '1000000000',
      };
      const s = setup();
      // The SDK adds the base fee (100 stroops) to the simulated resource fee.
      s.fee('999999900');
      expect((await s.chain.prepare(s.intent)).tx.fee).toBe('1000000000');
      s.fee('999999901');
      await expect(s.chain.prepare(s.intent)).rejects.toThrow('fee ceiling');
      s.fee('153278463');
      s.network.mockResolvedValue({ passphrase: Networks.PUBLIC } as any);
      await expect(s.chain.prepare(s.intent)).rejects.toThrow('TESTNET');
    } finally {
      process.env = originalEnv;
    }
  });
  it('rejects stale ledger clocks, stale negative receipt simulations and restoration', async () => {
    const s = setup();
    s.ledger.mockResolvedValue({ sequence: 110, closeTime: '1' } as any);
    await expect(currentTimestampUs(s.chain.server)).rejects.toThrow(
      '45 seconds',
    );
    s.simulate.mockResolvedValue({
      latestLedger: 100,
      transactionData: new SorobanDataBuilder(),
      result: { retval: nativeToScVal(null), auth: [] },
    } as any);
    await expect(s.chain.record(s.intent.intentId, 110)).rejects.toThrow(
      'Stale',
    );
    s.simulate.mockResolvedValue({
      latestLedger: 110,
      transactionData: new SorobanDataBuilder(),
      restorePreamble: { transactionData: new SorobanDataBuilder() },
      result: { retval: nativeToScVal(null), auth: [] },
    } as any);
    await expect(s.chain.record(s.intent.intentId)).rejects.toThrow(
      'restoration',
    );
  });
  it('verifies actual chain config, keeper, weights, manager and all three WASMs before execution', async () => {
    const s = setup();
    s.verify.mockRestore();
    const m = s.manifest;
    const hashes = {
      [m.contracts.vault]: m.wasmHashes.indexVault,
      [m.contracts.oracle]: m.wasmHashes.mockPythLazer,
      [m.contracts.mockSodax]: m.wasmHashes.mockSodax,
    };
    jest.spyOn(s.chain.server, 'getContractInstance').mockImplementation(
      async (id) =>
        ({
          executable: {
            type: 'contractExecutableWasm',
            wasmHash: { value: Buffer.from(hashes[id], 'hex') },
          },
        }) as any,
    );
    const execution = {
      keeper: m.keeper,
      asset_manager: m.contracts.mockSodax,
      reserve_bps: 1000,
      max_slippage_bps: 100,
    };
    const read = jest
      .spyOn(s.chain, 'read')
      .mockImplementation(async (method) =>
        method === 'config'
          ? {
              admin: m.issuer,
              usdc: m.contracts.usdc,
              oracle: m.contracts.oracle,
              paused: false,
            }
          : method === 'execution_config'
            ? execution
            : m.feeds.map((f) => ({
                token: f.token,
                feed_id: f.feedId,
                weight_bps: f.weightBps,
                decimals: 7,
              })),
      );
    await expect(s.chain.verify()).resolves.toEqual({
      reserveBps: 1000,
      slippageBps: 100,
    });
    execution.keeper = m.issuer;
    await expect(s.chain.verify()).rejects.toThrow('Execution config');
    execution.keeper = m.keeper;
    read.mockResolvedValueOnce({
      admin: m.issuer,
      usdc: m.contracts.vault,
      oracle: m.contracts.oracle,
      paused: false,
    });
    await expect(s.chain.verify()).rejects.toThrow('Vault config');
    hashes[m.contracts.mockSodax] = 'f'.repeat(64);
    await expect(s.chain.verify()).rejects.toThrow('WASM');
  });

  it('encodes MarketPriceService quotes with fresh ledger timestamps and records priceSource', async () => {
    const f = fixture();
    const quotes = {
      AAPL: 34_908_000n,
      NVDA: 16_505_000n,
      TSLA: 38_546_000n,
      SPY: 72_229_000n,
    };
    const marketPrice = new MarketPriceService({
      feeds: f.manifest.feeds,
      provider: {
        source: 'yahoo',
        fetchQuotes: async (feeds) =>
          feeds.map((feed) => ({
            code: feed.code,
            feedId: feed.feedId,
            price: quotes[feed.code as keyof typeof quotes],
            exponent: -5,
            quotedAt: '2026-11-20T20:00:00.000Z',
          })),
      },
    });
    const chain = new KeeperChain(f.config, marketPrice);
    const closeSec = Math.floor(Date.now() / 1000);
    jest.spyOn(chain.server, 'getLatestLedger').mockResolvedValue({
      sequence: 110,
      closeTime: String(closeSec),
    } as any);

    const scval = await chain.prices();
    expect(chain.priceSource).toBe('yahoo');
    const bytes = Buffer.from(scValToNative(scval) as Uint8Array);
    // Envelope is 71 bytes; payload header is 14 bytes; each feed is 27 bytes.
    const payload = bytes.subarray(71);
    expect(payload.readBigUInt64LE(4)).toBe(BigInt(closeSec) * 1_000_000n);
    expect(payload[13]).toBe(4);
    const decoded = Array.from({ length: 4 }, (_, i) => {
      const offset = 14 + i * 27;
      return {
        feedId: payload.readUInt32LE(offset),
        price: payload.readBigInt64LE(offset + 6),
        exponent: payload.readInt16LE(offset + 15),
        timestampUs: payload.readBigUInt64LE(offset + 19),
      };
    });
    expect(decoded.map((d) => [d.feedId, d.price, d.exponent])).toEqual([
      [922, 34_908_000n, -5],
      [1314, 16_505_000n, -5],
      [1435, 38_546_000n, -5],
      [1398, 72_229_000n, -5],
    ]);
    expect(
      decoded.every((d) => d.timestampUs === BigInt(closeSec) * 1_000_000n),
    ).toBe(true);

    jest
      .spyOn(chain, 'verify')
      .mockResolvedValue({ reserveBps: 1000, slippageBps: 100 });
    jest.spyOn(chain, 'read').mockResolvedValue({
      usdc_balance: 1_000_000n,
      total_value: 1_000_000n,
      total_supply: 1_000_000n,
      holdings: f.manifest.feeds.map((feed) => ({
        token: feed.token,
        balance: 0n,
        price: quotes[feed.code as keyof typeof quotes],
        exponent: -5,
        value: 0n,
      })),
    });
    const basket = await chain.snapshot();
    expect(basket.holdings.map((h) => [h.price, h.exponent])).toEqual([
      [34_908_000n, -5],
      [16_505_000n, -5],
      [38_546_000n, -5],
      [72_229_000n, -5],
    ]);
  });
});

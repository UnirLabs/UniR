import {
  Account,
  Address,
  nativeToScVal,
  Networks,
  scValToNative,
  SorobanDataBuilder,
  xdr,
  type Transaction,
} from '@stellar/stellar-sdk';

import { fixture } from '@/background/keeper/keeper-test-fixtures';
import { FixedPriceProvider } from '@/libs/market-price/fixed-price.provider';
import {
  MarketPriceService,
  type MarketPriceProvider,
} from '@/libs/market-price/market-price.service';

import { VaultSimulationError } from './testnet-safety';
import { VaultReader } from './vault-reader';

const i128 = (value: bigint) => nativeToScVal(value, { type: 'i128' });
function navView(overrides: Record<string, xdr.ScVal> = {}): xdr.ScVal {
  const fields: Record<string, xdr.ScVal> = {
    holdings: xdr.ScVal.scvVec([]),
    nav_per_share: i128(16_228_350_729n),
    price_timestamp_us: nativeToScVal(1n, { type: 'u64' }),
    total_supply: i128(43_879n),
    total_value: i128(71_210_002n),
    usdc_balance: i128(7_121_000n),
    ...overrides,
  };
  return xdr.ScVal.scvMap(
    Object.entries(fields).map(
      ([key, val]) =>
        new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(key), val }),
    ),
  );
}

function setup(provider: MarketPriceProvider = new FixedPriceProvider()) {
  const f = fixture();
  let simulation: Record<string, unknown> = {
    _parsed: true,
    id: 'sim',
    latestLedger: 4242,
    events: [],
    minResourceFee: '100',
    transactionData: new SorobanDataBuilder(),
    result: { retval: navView(), auth: [] },
  };
  const server = {
    getNetwork: jest.fn().mockResolvedValue({ passphrase: Networks.TESTNET }),
    getLatestLedger: jest.fn().mockImplementation(async () => ({
      sequence: 4242,
      closeTime: String(Math.floor(Date.now() / 1000)),
    })),
    getAccount: jest
      .fn()
      .mockImplementation(async (id: string) => new Account(id, '10')),
    simulateTransaction: jest
      .fn()
      .mockImplementation(async () => simulation as any),
  };
  const marketPrice = new MarketPriceService({
    provider,
    feeds: f.manifest.feeds,
  });
  const reader = new VaultReader({
    manifest: f.manifest,
    marketPrice,
    server: server as any,
  });
  return {
    ...f,
    reader,
    server,
    setSimulation: (value: Record<string, unknown>) => (simulation = value),
  };
}

describe('VaultReader', () => {
  it('simulates nav with a Lazer payload from the keeper public account and never signs', async () => {
    const s = setup();
    const reading = await s.reader.nav();
    expect(reading).toEqual({
      ledger: 4242,
      navPerShare: 16_228_350_729n,
      totalValue: 71_210_002n,
      totalSupply: 43_879n,
      usdcBalance: 7_121_000n,
      priceSource: 'fixed',
      priceStale: false,
    });
    expect(s.server.getAccount).toHaveBeenCalledWith(s.manifest.keeper);
    const tx = s.server.simulateTransaction.mock.calls[0][0] as Transaction;
    expect(tx.source).toBe(s.manifest.keeper);
    expect(tx.signatures).toHaveLength(0);
    expect(tx.networkPassphrase).toBe(Networks.TESTNET);
    const op = tx.operations[0];
    if (
      op.type !== 'invokeHostFunction' ||
      op.func.type !== 'hostFunctionTypeInvokeContract'
    )
      throw new Error('wrong operation');
    const call = op.func.value;
    expect(Address.fromScAddress(call.contractAddress).toString()).toBe(
      s.manifest.contracts.vault,
    );
    expect(call.functionName.toString()).toBe('nav');
    expect(call.args).toHaveLength(1);
    const payload = Buffer.from(scValToNative(call.args[0]) as Uint8Array);
    // 71-byte mock envelope + 14-byte header + 27 bytes per configured feed.
    expect(payload.length).toBe(71 + 14 + 27 * s.manifest.feeds.length);
    expect(payload.readUInt32LE(71)).toBe(2479346549);
  });

  it('checks the TESTNET passphrase once and refuses other networks', async () => {
    const s = setup();
    await s.reader.nav();
    await s.reader.nav();
    expect(s.server.getNetwork).toHaveBeenCalledTimes(1);

    const other = setup();
    other.server.getNetwork.mockResolvedValue({
      passphrase: Networks.PUBLIC,
    });
    await expect(other.reader.nav()).rejects.toThrow('not TESTNET');
    expect(other.server.simulateTransaction).not.toHaveBeenCalled();
  });

  it('reports the fallback price source when quotes are unavailable', async () => {
    const s = setup({
      source: 'yahoo',
      fetchQuotes: () => Promise.reject(new Error('offline')),
    });
    const reading = await s.reader.nav();
    expect(reading.priceSource).toBe('fallback');
    expect(reading.priceStale).toBe(true);
  });

  it('maps contract simulation errors to sanitized public errors', async () => {
    const s = setup();
    s.setSimulation({
      _parsed: true,
      id: 'sim',
      latestLedger: 4242,
      events: [],
      error: 'HostError: Error(Contract, #12)\nprivate diagnostics',
    });
    await expect(s.reader.nav()).rejects.toBeInstanceOf(VaultSimulationError);
  });

  it('rejects malformed or non-positive NAV views', async () => {
    const s = setup();
    s.setSimulation({
      _parsed: true,
      id: 'sim',
      latestLedger: 4242,
      events: [],
      minResourceFee: '100',
      transactionData: new SorobanDataBuilder(),
      result: { retval: navView({ nav_per_share: i128(0n) }), auth: [] },
    });
    await expect(s.reader.nav()).rejects.toThrow('NAV per share');
    s.setSimulation({
      _parsed: true,
      id: 'sim',
      latestLedger: 4242,
      events: [],
      minResourceFee: '100',
      transactionData: new SorobanDataBuilder(),
      result: { retval: i128(5n), auth: [] },
    });
    await expect(s.reader.nav()).rejects.toThrow('Invalid on-chain NAV view');
  });
});

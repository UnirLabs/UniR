import {
  assertKeeperIdle,
  assertWeek4Resume,
  main,
  smokeApiUrl,
} from './e2e-week4-testnet';
import { PublicError } from './testnet-env';

const VAULT = 'CDFBRYZCIFR6AHKKOACI6VWMULCBPEIMC6UAK6KJMQSV5N7AP5VEVXIW';
const counts = (overrides: Record<string, number> = {}) =>
  ['PLANNED', 'SUBMITTED', 'CONFIRMED', 'FAILED', 'EXPIRED', 'CANCELLED'].map(
    (label) => ({ label, count: overrides[label] ?? 0 }),
  );

// Entry-point and preflight checks deliberately use no environment, DB, RPC or signer.
// The live smoke validates the actual worker rather than a second fake keeper.
describe('week-4 smoke CLI safety', () => {
  it('prints help without loading credentials or contacting RPC', async () => {
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      await main(['--help']);
      expect(log).toHaveBeenCalledWith(expect.stringContaining('Single-use'));
    } finally {
      log.mockRestore();
    }
  });
  it.each([
    ['--fresh'],
    ['--resume'],
    ['--resume-confirmed', '--fresh'],
    ['--help', '--fresh'],
    ['--resume-empty', '--fresh'],
    ['mainnet'],
  ])(
    'rejects unsupported option %s before creating a journal',
    async (...args) => {
      await expect(main(args)).rejects.toBeInstanceOf(PublicError);
    },
  );
});

describe('week-4 Keeper API URL', () => {
  it.each([
    ['http://localhost:3002', 'http://localhost:3002'],
    ['http://127.0.0.1:3002/', 'http://127.0.0.1:3002'],
    ['https://api.example.test/base/', 'https://api.example.test/base'],
  ])('accepts %s', (input, expected) => {
    expect(smokeApiUrl(input)).toBe(expected);
  });
  it.each([
    [undefined],
    [''],
    ['not a url'],
    ['http://api.example.test'],
    ['https://user:pass@api.example.test'],
    ['https://api.example.test?token=1'],
    ['ftp://localhost'],
  ])('rejects %s', (input) => {
    expect(() => smokeApiUrl(input)).toThrow(PublicError);
  });
});

describe('week-4 Keeper idle preflight', () => {
  const ok = {
    enabled: true,
    ready: true,
    deployment: { vault: VAULT },
    counts: counts({ CONFIRMED: 28, CANCELLED: 1 }),
  };
  it('accepts an enabled, ready, idle read model for the manifest vault', () => {
    expect(() => assertKeeperIdle(ok, VAULT)).not.toThrow();
  });
  it.each(['PLANNED', 'SUBMITTED', 'FAILED', 'EXPIRED'])(
    'rejects unresolved %s intents',
    (label) => {
      expect(() =>
        assertKeeperIdle({ ...ok, counts: counts({ [label]: 1 }) }, VAULT),
      ).toThrow(PublicError);
    },
  );
  it.each([
    [{ ...ok, enabled: false }],
    [{ ...ok, ready: false }],
    [{ ...ok, counts: null }],
    [{ ...ok, counts: [] }],
    [{ ...ok, deployment: { vault: 'CA57ZHJ' } }],
    [{ ...ok, deployment: null }],
  ])('rejects a disabled, unavailable or mismatched status', (status) => {
    expect(() => assertKeeperIdle(status, VAULT)).toThrow(PublicError);
  });
});

describe('week-4 resume gate', () => {
  const ok = { status: 'SUCCESS' };
  const journal = (transactions: Record<string, { status: string }>) => ({
    complete: false,
    transactions,
  });
  const stopped = { status: 'STOPPED' };
  it('allows resume-empty only for a journal without transactions', () => {
    expect(() => assertWeek4Resume(journal({}), 'empty')).not.toThrow();
    expect(() => assertWeek4Resume(journal({ deposit: ok }), 'empty')).toThrow(
      PublicError,
    );
  });
  it('never starts a new run over an existing journal', () => {
    expect(() => assertWeek4Resume(journal({}), 'new')).toThrow(PublicError);
  });
  it.each([[{ deposit: ok }], [{ deposit: ok, 'redeem-drain-reserve': ok }]])(
    'allows confirmed resume of SUCCESS investor receipts %#',
    (txs) => {
      expect(() =>
        assertWeek4Resume(journal(txs), 'confirmed', stopped),
      ).not.toThrow();
    },
  );
  it.each([
    [journal({}), stopped],
    [journal({ deposit: { status: 'PENDING' } }), stopped],
    [journal({ deposit: { status: 'FAILED' } }), stopped],
    [journal({ 'redeem-drain-reserve': ok }), stopped],
    [journal({ deposit: ok, 'redeem-in-kind': ok }), stopped],
    [journal({ deposit: ok, 'stock-trustlines': ok }), stopped],
    [{ complete: true, transactions: { deposit: ok } }, stopped],
    [journal({ deposit: ok }), { status: 'RUNNING' }],
    [journal({ deposit: ok }), undefined],
  ])('rejects unresolved, in-kind, completed or unstopped runs %#', (j, r) => {
    expect(() => assertWeek4Resume(j, 'confirmed', r)).toThrow(PublicError);
  });
});

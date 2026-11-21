import {
  assertUnchanged,
  decodeExpertLedger,
  evaluateGates,
  latestArchivedEvent,
  RETENTION_MARGIN,
  scanRetention,
  type GateInput,
} from './advance-cursor';

const vault = 'CDFBRYZCIFR6AHKKOACI6VWMULCBPEIMC6UAK6KJMQSV5N7AP5VEVXIW';
const scan = {
  oldestLedger: 5_728_345,
  latestLedger: 5_849_304,
  scannedFrom: 5_728_365,
  scannedThrough: 5_849_304,
  pages: 13,
  events: 0,
};
const input = (overrides: Partial<GateInput> = {}): GateInput => ({
  saved: { vault, lastLedger: '5560000', cursor: null },
  unresolvedIntents: 0,
  unprocessedEvents: 0,
  expert: {
    latestEventId: '023849304854691841-0006',
    latestEventLedger: 5_552_849,
    latestEventTs: 1793787885,
  },
  scan,
  ...overrides,
});

describe('keeper cursor advance gates', () => {
  it('decodes the ledger from a Stellar Expert TOID event id', () => {
    expect(decodeExpertLedger('023849304854691841-0006')).toBe(5_552_849);
    expect(() => decodeExpertLedger('abc')).toThrow('Unexpected');
    expect(() => decodeExpertLedger('0-1')).toThrow('Invalid');
  });

  it('is READY only when every gate passes and advances to the scanned tip', () => {
    expect(evaluateGates(input())).toEqual({
      status: 'READY',
      newLastLedger: 5_849_304,
    });
  });

  it('reports NO_GAP when the cursor is still inside retention', () => {
    expect(
      evaluateGates(
        input({ saved: { vault, lastLedger: '5800000', cursor: null } }),
      ),
    ).toEqual({ status: 'NO_GAP' });
  });

  it.each([
    [{ saved: null }, 'No saved cursor'],
    [{ unresolvedIntents: 1 }, 'unresolved swap intent'],
    [{ unprocessedEvents: 2 }, 'unprocessed vault event'],
    [{ expert: null }, 'no vault events'],
    [{ scan: { ...scan, events: 1 } }, 'inside RPC retention'],
    [
      {
        expert: {
          latestEventId: 'x',
          latestEventLedger: 5_560_001,
          latestEventTs: null,
        },
      },
      'after the saved cursor',
    ],
    [
      {
        saved: { vault, lastLedger: '5552849', cursor: 'partial' },
      },
      'after the saved cursor',
    ],
  ])('blocks %p', (overrides, message) => {
    const result = evaluateGates(input(overrides as Partial<GateInput>));
    expect(result.status).toBe('BLOCKED');
    expect(JSON.stringify(result)).toContain(message);
  });

  it('requires the cursor to be unchanged before writing', () => {
    const before = { vault, lastLedger: '10', cursor: null };
    expect(() => assertUnchanged(before, { ...before })).not.toThrow();
    expect(() =>
      assertUnchanged(before, { ...before, lastLedger: '11' }),
    ).toThrow('Cursor changed');
    expect(() => assertUnchanged(before, { ...before, cursor: 'x' })).toThrow(
      'Cursor changed',
    );
    expect(() => assertUnchanged(before, null)).toThrow('Cursor changed');
  });

  it('scans the full retention window in 10k-ledger pages and stops on any event', async () => {
    const getHealth = jest.fn().mockResolvedValue({
      status: 'healthy',
      oldestLedger: 1000,
      latestLedger: 25_000,
    });
    const getEvents = jest.fn(async (request: any) => ({
      events: [],
      oldestLedger: 1000,
      latestLedger: 25_000,
      cursor: 'c',
      ...request,
    }));
    const result = await scanRetention({ getHealth, getEvents } as any, vault);
    expect(result).toMatchObject({
      scannedFrom: 1000 + RETENTION_MARGIN,
      scannedThrough: 25_000,
      pages: 3,
      events: 0,
    });
    expect(
      getEvents.mock.calls.map(([r]) => [r.startLedger, r.endLedger]),
    ).toEqual([
      [1020, 11_020],
      [11_020, 21_020],
      [21_020, 25_001],
    ]);
    expect(getEvents.mock.calls[0][0].filters).toEqual([
      { type: 'contract', contractIds: [vault] },
    ]);

    getEvents.mockImplementationOnce(async () => ({
      events: [{ id: 'e' }],
      oldestLedger: 1000,
      latestLedger: 25_000,
    }));
    const hit = await scanRetention({ getHealth, getEvents } as any, vault);
    expect(hit).toMatchObject({ pages: 1, events: 1 });
  });

  it('reports RPC failures with a public message only', async () => {
    const server = {
      getHealth: async () => ({
        status: 'healthy',
        oldestLedger: 1000,
        latestLedger: 5000,
      }),
      getEvents: async () => {
        throw new Error('https://rpc.example/?key=SECRET');
      },
    };
    const error = await scanRetention(server as any, vault).catch((e) => e);
    expect(error.message).toBe(
      'RPC getEvents failed for ledgers 1020-5000; rerun.',
    );
  });
  it('fails when retention moves during the scan', async () => {
    const server = {
      getHealth: async () => ({
        status: 'healthy',
        oldestLedger: 1000,
        latestLedger: 5000,
      }),
      getEvents: async () => ({
        events: [],
        oldestLedger: 2000,
        latestLedger: 5000,
      }),
    };
    await expect(scanRetention(server as any, vault)).rejects.toThrow(
      'retention moved',
    );
  });

  it('reads the latest archived vault event from Stellar Expert', async () => {
    const fetchFn = jest.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        _embedded: {
          records: [
            { id: '023849304854691841-0006', ts: 1793787885, contract: vault },
          ],
        },
      }),
    }));
    await expect(latestArchivedEvent(vault, fetchFn as any)).resolves.toEqual({
      latestEventId: '023849304854691841-0006',
      latestEventLedger: 5_552_849,
      latestEventTs: 1793787885,
    });
    expect(String((fetchFn.mock.calls[0] as unknown[])[0])).toContain(
      `/contract/${vault}/events?order=desc&limit=1`,
    );
    const wrong = jest.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        _embedded: { records: [{ id: '1-1', contract: 'OTHER' }] },
      }),
    }));
    await expect(latestArchivedEvent(vault, wrong as any)).rejects.toThrow(
      'Unexpected Stellar Expert event record',
    );
    const down = jest.fn(async () => ({ ok: false, status: 503 }));
    await expect(latestArchivedEvent(vault, down as any)).rejects.toThrow(
      '503',
    );
  });
});

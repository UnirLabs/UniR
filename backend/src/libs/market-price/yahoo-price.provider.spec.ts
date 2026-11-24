import { FEEDS } from '@/libs/soroban/lazer-payload';

import {
  YahooPriceProvider,
  parseYahooChartResponse,
} from './yahoo-price.provider';

function yahooBody(symbol: string, price: number, time = 1795467601) {
  return {
    chart: {
      result: [
        {
          meta: {
            currency: 'USD',
            symbol,
            regularMarketPrice: price,
            regularMarketTime: time,
          },
        },
      ],
      error: null,
    },
  };
}

describe('YahooPriceProvider', () => {
  it('fetches and parses all four feeds from Yahoo v8 chart', async () => {
    const mockPricesBySymbol: Record<string, number> = {
      AAPL: 349.08,
      NVDA: 165.05,
      TSLA: 385.46,
      SPY: 722.29,
    };
    const fetchImpl = jest.fn(
      async (input: RequestInfo | URL, _init?: RequestInit) => {
        const url = String(input);
        const code = Object.keys(mockPricesBySymbol).find((sym) =>
          url.includes(`/v8/finance/chart/${sym}?`),
        )!;
        return {
          ok: true,
          status: 200,
          json: async () => yahooBody(code, mockPricesBySymbol[code]),
        } as Response;
      },
    );

    const provider = new YahooPriceProvider({ fetchImpl, timeoutMs: 2000 });
    const quotes = await provider.fetchQuotes(FEEDS);

    expect(fetchImpl).toHaveBeenCalledTimes(4);
    for (const call of fetchImpl.mock.calls) {
      const init = call[1] as RequestInit;
      const headers = init.headers as Record<string, string>;
      expect(headers['User-Agent']).toBeTruthy();
      expect(headers.Accept).toBe('application/json');
      expect(init.signal).toBeDefined();
    }
    expect(quotes).toEqual([
      {
        code: 'AAPL',
        feedId: 922,
        price: 34_908_000n,
        exponent: -5,
        quotedAt: new Date(1795467601 * 1000).toISOString(),
      },
      {
        code: 'NVDA',
        feedId: 1314,
        price: 16_505_000n,
        exponent: -5,
        quotedAt: new Date(1795467601 * 1000).toISOString(),
      },
      {
        code: 'TSLA',
        feedId: 1435,
        price: 38_546_000n,
        exponent: -5,
        quotedAt: new Date(1795467601 * 1000).toISOString(),
      },
      {
        code: 'SPY',
        feedId: 1398,
        price: 72_229_000n,
        exponent: -5,
        quotedAt: new Date(1795467601 * 1000).toISOString(),
      },
    ]);
  });

  it('throws on non-200 HTTP responses and invalid JSON', async () => {
    const httpErrorProvider = new YahooPriceProvider({
      fetchImpl: jest.fn().mockResolvedValue({ ok: false, status: 429 }),
    });
    await expect(httpErrorProvider.fetchQuotes([FEEDS[0]])).rejects.toThrow(
      'HTTP 429',
    );

    const badJsonProvider = new YahooPriceProvider({
      fetchImpl: jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => {
          throw new SyntaxError('unexpected token');
        },
      }),
    });
    await expect(badJsonProvider.fetchQuotes([FEEDS[0]])).rejects.toThrow(
      'valid JSON',
    );
  });

  it.each([
    ['null payload', null],
    ['missing chart', {}],
    [
      'chart.error set',
      { chart: { result: null, error: { code: 'Not Found' } } },
    ],
    ['empty result', { chart: { result: [], error: null } }],
    ['missing meta', { chart: { result: [{}], error: null } }],
    [
      'symbol mismatch',
      {
        chart: {
          result: [
            {
              meta: {
                symbol: 'MSFT',
                currency: 'USD',
                regularMarketPrice: 400,
                regularMarketTime: 1795467601,
              },
            },
          ],
          error: null,
        },
      },
    ],
    [
      'non-USD currency',
      {
        chart: {
          result: [
            {
              meta: {
                symbol: 'AAPL',
                currency: 'EUR',
                regularMarketPrice: 300,
                regularMarketTime: 1795467601,
              },
            },
          ],
          error: null,
        },
      },
    ],
    [
      'zero price',
      {
        chart: {
          result: [
            {
              meta: {
                symbol: 'AAPL',
                currency: 'USD',
                regularMarketPrice: 0,
                regularMarketTime: 1795467601,
              },
            },
          ],
          error: null,
        },
      },
    ],
    [
      'non-numeric price',
      {
        chart: {
          result: [
            {
              meta: {
                symbol: 'AAPL',
                currency: 'USD',
                regularMarketPrice: '349.08',
                regularMarketTime: 1795467601,
              },
            },
          ],
          error: null,
        },
      },
    ],
    [
      'invalid regularMarketTime',
      {
        chart: {
          result: [
            {
              meta: {
                symbol: 'AAPL',
                currency: 'USD',
                regularMarketPrice: 349.08,
                regularMarketTime: 0,
              },
            },
          ],
          error: null,
        },
      },
    ],
  ])('rejects malformed payload (%s)', (_label, payload) => {
    expect(() => parseYahooChartResponse(payload, FEEDS[0])).toThrow();
  });
});

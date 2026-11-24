import {
  PRICE_EXPONENT,
  decimalToFixedInt,
  type FeedDescriptor,
  type MarketPriceProvider,
  type MarketQuote,
} from './market-price.service';

export const DEFAULT_YAHOO_BASE_URL = 'https://query1.finance.yahoo.com';
export const DEFAULT_YAHOO_TIMEOUT_MS = 5_000;

export const YAHOO_USER_AGENT =
  'Mozilla/5.0 (compatible; UniR-Testnet-Oracle/1.0)';

export type YahooPriceProviderOptions = {
  timeoutMs?: number;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function parseYahooChartResponse(
  payload: unknown,
  feed: FeedDescriptor,
): MarketQuote {
  if (!isRecord(payload)) {
    throw new Error('Invalid Yahoo chart payload.');
  }
  const chart = payload.chart;
  if (!isRecord(chart)) {
    throw new Error('Missing chart object in Yahoo response.');
  }
  if (chart.error !== null && chart.error !== undefined) {
    throw new Error('Yahoo chart returned an error.');
  }
  const results = chart.result;
  if (!Array.isArray(results) || results.length === 0) {
    throw new Error('Yahoo chart result is empty.');
  }
  const first = results[0];
  if (!isRecord(first) || !isRecord(first.meta)) {
    throw new Error('Missing chart meta in Yahoo response.');
  }
  const meta = first.meta;

  if (
    typeof meta.symbol === 'string' &&
    meta.symbol.toUpperCase() !== feed.code.toUpperCase()
  ) {
    throw new Error(`Yahoo chart symbol mismatch for ${feed.code}.`);
  }
  if (
    typeof meta.currency === 'string' &&
    meta.currency.toUpperCase() !== 'USD'
  ) {
    throw new Error(`Unsupported quote currency for ${feed.code}.`);
  }

  const rawPrice = meta.regularMarketPrice;
  if (typeof rawPrice !== 'number' || !Number.isFinite(rawPrice)) {
    throw new Error(`Invalid regularMarketPrice for ${feed.code}.`);
  }
  const price = decimalToFixedInt(rawPrice, PRICE_EXPONENT);

  const rawTime = meta.regularMarketTime;
  if (
    typeof rawTime !== 'number' ||
    !Number.isSafeInteger(rawTime) ||
    rawTime <= 0
  ) {
    throw new Error(`Invalid regularMarketTime for ${feed.code}.`);
  }
  const quotedDate = new Date(rawTime * 1000);
  if (Number.isNaN(quotedDate.getTime())) {
    throw new Error(`Invalid quote timestamp for ${feed.code}.`);
  }

  return {
    code: feed.code,
    feedId: feed.feedId,
    price,
    exponent: PRICE_EXPONENT,
    quotedAt: quotedDate.toISOString(),
  };
}

export class YahooPriceProvider implements MarketPriceProvider {
  readonly source = 'yahoo' as const;
  private readonly timeoutMs: number;
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: YahooPriceProviderOptions = {}) {
    this.timeoutMs = options.timeoutMs ?? DEFAULT_YAHOO_TIMEOUT_MS;
    this.baseUrl = (options.baseUrl ?? DEFAULT_YAHOO_BASE_URL).replace(
      /\/+$/,
      '',
    );
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async fetchQuotes(feeds: readonly FeedDescriptor[]): Promise<MarketQuote[]> {
    return Promise.all(feeds.map((feed) => this.fetchSingle(feed)));
  }

  private async fetchSingle(feed: FeedDescriptor): Promise<MarketQuote> {
    const url = `${this.baseUrl}/v8/finance/chart/${encodeURIComponent(feed.code)}?range=1d&interval=1d`;
    const response = await this.fetchImpl(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': YAHOO_USER_AGENT,
      },
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (!response.ok) {
      throw new Error(
        `Yahoo quote request failed for ${feed.code} (HTTP ${response.status}).`,
      );
    }
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new Error(
        `Yahoo quote response was not valid JSON for ${feed.code}.`,
      );
    }
    return parseYahooChartResponse(body, feed);
  }
}

import {
  FALLBACK_FIXED_PRICE,
  PRICE_EXPONENT,
  type FeedDescriptor,
  type MarketPriceProvider,
  type MarketQuote,
} from './market-price.service';

export class FixedPriceProvider implements MarketPriceProvider {
  readonly source = 'fixed' as const;
  private readonly now: () => number;

  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  async fetchQuotes(feeds: readonly FeedDescriptor[]): Promise<MarketQuote[]> {
    const quotedAt = new Date(this.now()).toISOString();
    return feeds.map((feed) => ({
      code: feed.code,
      feedId: feed.feedId,
      price: FALLBACK_FIXED_PRICE,
      exponent: PRICE_EXPONENT,
      quotedAt,
    }));
  }
}

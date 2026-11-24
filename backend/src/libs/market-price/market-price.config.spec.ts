import {
  createMarketPriceConfig,
  createMarketPriceService,
} from './market-price.config';

describe('market price config', () => {
  it('defaults to yahoo source with 60s TTL and 5s timeout', () => {
    expect(createMarketPriceConfig({})).toEqual({
      source: 'yahoo',
      ttlMs: 60_000,
      timeoutMs: 5_000,
    });
  });

  it('accepts explicit fixed source and valid numeric overrides', async () => {
    const cfg = createMarketPriceConfig({
      MOCK_PRICE_SOURCE: 'fixed',
      MOCK_PRICE_TTL_MS: '30000',
      MOCK_PRICE_TIMEOUT_MS: '3000',
    });
    expect(cfg).toEqual({
      source: 'fixed',
      ttlMs: 30_000,
      timeoutMs: 3_000,
    });
    const service = createMarketPriceService(cfg);
    const snapshot = await service.get();
    expect(snapshot.source).toBe('fixed');
  });

  it.each([
    { MOCK_PRICE_SOURCE: 'finnhub' },
    { MOCK_PRICE_TTL_MS: '100' },
    { MOCK_PRICE_TTL_MS: '999999' },
    { MOCK_PRICE_TIMEOUT_MS: '100' },
    { MOCK_PRICE_TIMEOUT_MS: '60000' },
  ])('rejects invalid env %p', (env) => {
    expect(() => createMarketPriceConfig(env)).toThrow();
  });
});

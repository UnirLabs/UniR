import { registerAs } from '@nestjs/config';
import { IsIn, IsInt, Max, Min } from 'class-validator';

import validateConfig from '@/utils/validate-config';

import { FixedPriceProvider } from './fixed-price.provider';
import {
  DEFAULT_PRICE_TTL_MS,
  MarketPriceService,
  type FeedDescriptor,
  type MockPriceSource,
} from './market-price.service';
import {
  DEFAULT_YAHOO_TIMEOUT_MS,
  YahooPriceProvider,
} from './yahoo-price.provider';

class MarketPriceEnvironment {
  @IsIn(['yahoo', 'fixed'])
  MOCK_PRICE_SOURCE: MockPriceSource = 'yahoo';

  @IsInt()
  @Min(5_000)
  @Max(300_000)
  MOCK_PRICE_TTL_MS: number = DEFAULT_PRICE_TTL_MS;

  @IsInt()
  @Min(1_000)
  @Max(30_000)
  MOCK_PRICE_TIMEOUT_MS: number = DEFAULT_YAHOO_TIMEOUT_MS;
}

export type MarketPriceConfig = {
  source: MockPriceSource;
  ttlMs: number;
  timeoutMs: number;
};

export function createMarketPriceConfig(
  env: Record<string, string | undefined>,
): MarketPriceConfig {
  const defaults = new MarketPriceEnvironment();
  const input = Object.fromEntries(
    Object.keys(defaults)
      .filter((key) => env[key] !== undefined && env[key] !== '')
      .map((key) => [key, env[key]]),
  );
  const values = validateConfig(input, MarketPriceEnvironment);
  return {
    source: values.MOCK_PRICE_SOURCE,
    ttlMs: values.MOCK_PRICE_TTL_MS,
    timeoutMs: values.MOCK_PRICE_TIMEOUT_MS,
  };
}

export function createMarketPriceService(
  config: MarketPriceConfig,
  options?: {
    feeds?: readonly FeedDescriptor[];
    onError?: (message: string) => void;
  },
): MarketPriceService {
  const provider =
    config.source === 'fixed'
      ? new FixedPriceProvider()
      : new YahooPriceProvider({ timeoutMs: config.timeoutMs });
  return new MarketPriceService({
    provider,
    feeds: options?.feeds,
    ttlMs: config.ttlMs,
    onError: options?.onError,
  });
}

export default registerAs<MarketPriceConfig>('marketPrice', () =>
  createMarketPriceConfig(process.env),
);

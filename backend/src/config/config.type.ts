import type { AuthConfig } from '@/api/auth/config/auth-config.type';
import type { KeeperConfig } from '@/background/keeper/keeper.config';
import type { NavHistoryConfig } from '@/background/nav-history/nav-history.config';
import type { DatabaseConfig } from '@/database/config/database-config.type';
import type { MarketPriceConfig } from '@/libs/market-price/market-price.config';
import type { StellarConfig } from '@/libs/stellar/config/stellar-config.type';
import type { RedisConfig } from '@/redis/config/redis-config.type';
import type { AppConfig } from './app-config.type';

export type AllConfigType = {
  app: AppConfig;
  database: DatabaseConfig;
  redis: RedisConfig;
  auth: AuthConfig;
  stellar: StellarConfig;
  marketPrice: MarketPriceConfig;
  keeper: KeeperConfig;
  navHistory: NavHistoryConfig;
};

import type { AuthConfig } from '@/api/auth/config/auth-config.type';
import type { KeeperConfig } from '@/background/keeper/keeper.config';
import type { DatabaseConfig } from '@/database/config/database-config.type';
import type { S3Config } from '@/libs/aws/config/s3-config.type';
import type { StellarConfig } from '@/libs/stellar/config/stellar-config.type';
import type { RedisConfig } from '@/redis/config/redis-config.type';
import type { AppConfig } from './app-config.type';

export type AllConfigType = {
  app: AppConfig;
  database: DatabaseConfig;
  redis: RedisConfig;
  auth: AuthConfig;
  s3: S3Config;
  stellar: StellarConfig;
  keeper: KeeperConfig;
};

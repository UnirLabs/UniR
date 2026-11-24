import { registerAs } from '@nestjs/config';
import { IsIn, IsInt, Max, Min } from 'class-validator';

import {
  keeperManifestPath,
  loadKeeperDeployment,
  type KeeperDeployment,
} from '@/libs/soroban/keeper-deployment';
import { check } from '@/libs/soroban/testnet-safety';
import validateConfig from '@/utils/validate-config';

export const DEFAULT_NAV_HISTORY_INTERVAL_MS = 600_000;

class NavHistoryEnvironment {
  @IsIn(['true', 'false'])
  NAV_HISTORY_ENABLED = 'false';

  @IsInt()
  @Min(60_000)
  @Max(3_600_000)
  NAV_HISTORY_INTERVAL_MS: number = DEFAULT_NAV_HISTORY_INTERVAL_MS;
}

/** Read-only sampler settings: public manifest + RPC URL, never a signing key. */
export type NavHistoryConfig = {
  enabled: boolean;
  intervalMs: number;
  manifest?: KeeperDeployment;
  rpcUrl?: string;
};

export function createNavHistoryConfig(
  env: Record<string, string | undefined>,
): NavHistoryConfig {
  const input = Object.fromEntries(
    Object.keys(new NavHistoryEnvironment())
      .filter((k) => env[k] !== undefined && env[k] !== '')
      .map((k) => [k, env[k]]),
  );
  const values = validateConfig(input, NavHistoryEnvironment);
  const config: NavHistoryConfig = {
    enabled: values.NAV_HISTORY_ENABLED === 'true',
    intervalMs: values.NAV_HISTORY_INTERVAL_MS,
  };
  if (!config.enabled) return config;
  check(
    env.STELLAR_NETWORK === 'TESTNET',
    'Enabled NAV history requires STELLAR_NETWORK=TESTNET.',
  );
  const manifest = loadKeeperDeployment(
    keeperManifestPath(env.KEEPER_MANIFEST_PATH),
  );
  const rpcUrl = env.STELLAR_RPC_URL || 'https://soroban-testnet.stellar.org';
  let url: URL;
  try {
    url = new URL(rpcUrl);
  } catch {
    url = new URL('invalid:');
  }
  check(
    url.protocol === 'https:' && !url.username && !url.password,
    'NAV history RPC requires HTTPS without embedded credentials.',
  );
  return { ...config, manifest, rpcUrl };
}

export default registerAs('navHistory', () =>
  createNavHistoryConfig(process.env),
);

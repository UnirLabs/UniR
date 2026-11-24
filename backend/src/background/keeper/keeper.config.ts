import { registerAs } from '@nestjs/config';
import { Keypair, StrKey } from '@stellar/stellar-sdk';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
} from 'class-validator';

import {
  keeperManifestPath,
  loadKeeperDeployment,
  type KeeperDeployment,
} from '@/libs/soroban/keeper-deployment';
import { check, PublicError } from '@/libs/soroban/testnet-safety';
import validateConfig from '@/utils/validate-config';

class KeeperEnvironment {
  @IsIn(['true', 'false'])
  KEEPER_ENABLED = 'false';

  // `observe`: ingest vault events only (no signing key, planning or swaps), for
  // a database that is not the signer's (e.g. local dev while the VPS keeper signs).
  @IsIn(['execute', 'observe'])
  KEEPER_MODE: KeeperMode = 'execute';

  @IsInt()
  @Min(1000)
  @Max(60000)
  // Explicit type: without it decorator metadata is Object and env strings are not coerced.
  KEEPER_POLL_INTERVAL_MS: number = 5000;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(4294967295)
  KEEPER_START_LEDGER?: number;

  @IsString()
  @Matches(/^\d+(\.\d{1,7})?$/)
  KEEPER_MIN_LEG_USDC = '0.01';

  @IsInt()
  @Min(1)
  @Max(10000)
  KEEPER_LOW_WATERMARK_BPS: number = 5000;
}
export type KeeperMode = 'execute' | 'observe';
export type KeeperConfig = {
  enabled: boolean;
  mode: KeeperMode;
  pollIntervalMs: number;
  minLeg: string;
  lowWatermarkBps: number;
  startLedger?: number;
  manifest?: KeeperDeployment;
  secretKey?: string;
  rpcUrl?: string;
};

export function createKeeperConfig(
  env: Record<string, string | undefined>,
): KeeperConfig {
  const input = Object.fromEntries(
    Object.keys(new KeeperEnvironment())
      .filter((k) => env[k] !== undefined)
      .map((k) => [k, env[k]]),
  );
  // Optional fields without initializers are not enumerable on older TS targets.
  if (env.KEEPER_START_LEDGER !== undefined)
    input.KEEPER_START_LEDGER = env.KEEPER_START_LEDGER;
  const values = validateConfig(input, KeeperEnvironment);
  const [whole, fraction = ''] = values.KEEPER_MIN_LEG_USDC.split('.');
  const minLeg = BigInt(whole) * 10_000_000n + BigInt(fraction.padEnd(7, '0'));
  check(
    minLeg >= 100_000n && minLeg < 1n << 127n,
    'Keeper minimum leg must be at least 0.01 USDC.',
  );
  const config: KeeperConfig = {
    enabled: values.KEEPER_ENABLED === 'true',
    mode: values.KEEPER_MODE,
    pollIntervalMs: values.KEEPER_POLL_INTERVAL_MS,
    minLeg: minLeg.toString(),
    lowWatermarkBps: values.KEEPER_LOW_WATERMARK_BPS,
  };
  if (!config.enabled) return config;
  check(
    env.STELLAR_NETWORK === 'TESTNET',
    'Enabled keeper requires STELLAR_NETWORK=TESTNET.',
  );
  const manifest = loadKeeperDeployment(
    keeperManifestPath(env.KEEPER_MANIFEST_PATH),
  );
  const startLedger =
    values.KEEPER_START_LEDGER ?? manifest.executionStartLedger;
  // Observe mode never reads the signing key, so it cannot sign even if one is present.
  if (config.mode === 'observe')
    return { ...config, manifest, startLedger, rpcUrl: keeperRpcUrl(env) };
  try {
    check(
      typeof env.UNIR_KEEPER_SECRET_KEY === 'string' &&
        StrKey.isValidEd25519SecretSeed(env.UNIR_KEEPER_SECRET_KEY),
      'Invalid keeper signing key (value withheld).',
    );
    const keeper = Keypair.fromSecret(env.UNIR_KEEPER_SECRET_KEY).publicKey();
    check(
      keeper === manifest.keeper && keeper !== manifest.issuer,
      'Keeper must match manifest and be distinct from admin.',
    );
    if (env.UNIR_INVESTOR_SECRET_KEY) {
      check(
        keeper !== Keypair.fromSecret(env.UNIR_INVESTOR_SECRET_KEY).publicKey(),
        'Keeper must be distinct from investor.',
      );
    }
    if (env.UNIR_INVESTOR_PUBLIC_KEY) {
      check(
        StrKey.isValidEd25519PublicKey(env.UNIR_INVESTOR_PUBLIC_KEY) &&
          keeper !== env.UNIR_INVESTOR_PUBLIC_KEY,
        'Invalid or non-distinct investor public account.',
      );
    }
    return {
      ...config,
      manifest,
      startLedger,
      secretKey: env.UNIR_KEEPER_SECRET_KEY,
      rpcUrl: keeperRpcUrl(env),
    };
  } catch (error) {
    if (error instanceof PublicError) throw error;
    throw new PublicError(
      'Invalid keeper credentials or RPC configuration (values withheld).',
    );
  }
}

function keeperRpcUrl(env: Record<string, string | undefined>): string {
  const rpcUrl = env.STELLAR_RPC_URL || 'https://soroban-testnet.stellar.org';
  let url: URL;
  try {
    url = new URL(rpcUrl);
  } catch {
    throw new PublicError('Invalid keeper RPC configuration (value withheld).');
  }
  check(
    url.protocol === 'https:' && !url.username && !url.password,
    'Keeper RPC requires HTTPS without embedded credentials.',
  );
  return rpcUrl;
}

export default registerAs('keeper', () => createKeeperConfig(process.env));

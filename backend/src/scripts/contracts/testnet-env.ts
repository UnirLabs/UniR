import { ConfigService } from '@nestjs/config';
import { Asset, Keypair, Networks, rpc, StrKey } from '@stellar/stellar-sdk';

import {
  check,
  PublicError,
  RPC_TIMEOUT_MS,
} from '../../libs/soroban/testnet-safety';

export * from '../../libs/soroban/testnet-safety';

export type TestnetEnv = {
  server: rpc.Server;
  rpcUrl: string;
  admin: Keypair;
  investor?: Keypair;
  usdc: string;
  usdcIssuer: string;
};

export function loadTestnetEnv(needsInvestor = false): TestnetEnv {
  const config = new ConfigService();
  const required = (name: string): string => {
    const value = config.get<string>(name)?.trim();
    check(value, `Missing ${name}`);
    return value;
  };
  check(
    required('STELLAR_NETWORK') === 'TESTNET',
    'Only STELLAR_NETWORK=TESTNET is allowed.',
  );
  check(
    required('STELLAR_NETWORK_PASSPHRASE') === Networks.TESTNET,
    'TESTNET passphrase required.',
  );
  const rpcUrl = required('STELLAR_RPC_URL');
  let url: URL;
  try {
    url = new URL(rpcUrl);
  } catch {
    throw new PublicError('Invalid STELLAR_RPC_URL.');
  }
  check(
    url.protocol === 'https:' && !url.username && !url.password && !url.hash,
    'RPC must use HTTPS without URL credentials or fragment.',
  );
  const key = (name: string): Keypair => {
    const secret = required(name);
    check(StrKey.isValidEd25519SecretSeed(secret), `Invalid ${name}`);
    return Keypair.fromSecret(secret);
  };
  const admin = key('UNIR_ADMIN_SECRET_KEY');
  const investor = needsInvestor ? key('UNIR_INVESTOR_SECRET_KEY') : undefined;
  check(
    !investor || investor.publicKey() !== admin.publicKey(),
    'Admin and investor must be different accounts.',
  );
  const usdcIssuer = required('STELLAR_USDC_ISSUER');
  const usdc = required('STELLAR_USDC_CONTRACT_ID');
  check(required('STELLAR_USDC_CODE') === 'USDC', 'USDC asset code required.');
  check(
    StrKey.isValidEd25519PublicKey(usdcIssuer) && StrKey.isValidContract(usdc),
    'Invalid USDC issuer or contract.',
  );
  check(
    new Asset('USDC', usdcIssuer).contractId(Networks.TESTNET) === usdc,
    'USDC contract must be the configured classic asset SAC on TESTNET.',
  );
  return {
    server: new rpc.Server(rpcUrl, { timeout: RPC_TIMEOUT_MS }),
    rpcUrl,
    admin,
    investor,
    usdc,
    usdcIssuer,
  };
}

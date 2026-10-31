import { ConfigService } from '@nestjs/config';
import { Asset, Keypair, Networks, rpc, StrKey } from '@stellar/stellar-sdk';

export const MAX_FEE_STROOPS = 10_000_000n; // Hard ceiling: 1 XLM per call, including resources.
export const MAX_UPLOAD_FEE_STROOPS = 50_000_000n; // WASM rent: 5 testnet XLM (27KB vault simulation costs ~2.3 XLM).
export const TX_TIMEOUT_SECONDS = 120;
export const RPC_TIMEOUT_MS = 20_000;
export const POLL_TIMEOUT_MS = 150_000;

/** Only explicitly constructed, public messages may leave a CLI error boundary. */
export class PublicError extends Error {}

export function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new PublicError(message);
}

export function reportFailure(error: unknown): void {
  // Never serialize SDK/HTTP errors, assertion objects, URLs, signed XDR or stacks.
  const message =
    error instanceof PublicError
      ? error.message
      : 'Unexpected failure; details withheld to protect credentials. Inspect the public journal/receipts before retrying.';
  console.error(message.replace(/S[A-Z2-7]{55}/g, '[REDACTED]'));
  process.exitCode = 1;
}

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

/** Called before every signature, not just at process startup. */
export async function assertTestnet(server: rpc.Server): Promise<void> {
  check(
    (await server.getNetwork()).passphrase === Networks.TESTNET,
    'RPC network passphrase is not TESTNET; refusing to sign.',
  );
}

/** Prefer ledger time, but do not silently use an old ledger during an outage. */
export async function currentTimestampUs(server: rpc.Server): Promise<bigint> {
  const ledger = await server.getLatestLedger();
  const closeTime = Number(ledger.closeTime);
  const wallTime = Math.floor(Date.now() / 1000);
  check(
    Number.isSafeInteger(closeTime) && Math.abs(wallTime - closeTime) <= 45,
    'Ledger/wall clock differs by more than 45 seconds.',
  );
  return BigInt(Math.max(closeTime, wallTime)) * 1_000_000n;
}

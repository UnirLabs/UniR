import { Networks, rpc } from '@stellar/stellar-sdk';

// Explicitly approved by the operator for the week-2 in-place upgrade (2026-11-04).
export const MAX_UPGRADE_FEE_STROOPS = 100_000_000n; // 10 TESTNET XLM; only bound upgrade(vault, hash).
export const MAX_FEE_STROOPS = 10_000_000n; // Default: 1 XLM per call, including resources.
export const MAX_UPLOAD_FEE_STROOPS = 50_000_000n; // WASM rent: 5 testnet XLM (27KB vault simulation costs ~2.3 XLM).
/** Explicit per-process TESTNET smoke override; default remains 1 XLM. Never persisted by scripts. */
export function testnetCallFeeCap(env = process.env): bigint {
  const value = env.UNIR_TESTNET_MAX_CALL_FEE_STROOPS;
  return value === undefined
    ? MAX_FEE_STROOPS
    : boundedTestnetFee(env, value, 10n);
}

/** Only the background keeper's execute_swap path may use the higher ceiling. */
export function keeperSwapFeeCap(env = process.env): bigint {
  const value = env.KEEPER_TESTNET_MAX_SWAP_FEE_STROOPS;
  return value === undefined
    ? testnetCallFeeCap(env)
    : boundedTestnetFee(env, value, 100n);
}

function boundedTestnetFee(
  env: NodeJS.ProcessEnv,
  value: string,
  maxXlm: bigint,
): bigint {
  check(
    env.STELLAR_NETWORK === 'TESTNET' &&
      env.STELLAR_NETWORK_PASSPHRASE === Networks.TESTNET,
    'Fee override is allowed only with the exact TESTNET configuration.',
  );
  check(/^\d+$/.test(value), 'Invalid testnet call fee ceiling.');
  const cap = BigInt(value);
  check(
    cap > 0n && cap <= maxXlm * 10_000_000n,
    `Testnet call fee ceiling must be positive and cannot exceed ${maxXlm} XLM.`,
  );
  return cap;
}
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

/** Called before every signature, not just at process startup. */
export async function assertTestnet(server: rpc.Server): Promise<void> {
  check(
    (await server.getNetwork()).passphrase === Networks.TESTNET,
    'RPC network passphrase is not TESTNET; refusing to sign.',
  );
}

/** Prefer ledger time, but do not silently use an old ledger during an outage. */
export async function currentTimestampUs(
  server: Pick<rpc.Server, 'getLatestLedger'>,
): Promise<bigint> {
  const ledger = await server.getLatestLedger();
  const closeTime = Number(ledger.closeTime);
  const wallTime = Math.floor(Date.now() / 1000);
  check(
    Number.isSafeInteger(closeTime) && Math.abs(wallTime - closeTime) <= 45,
    'Ledger/wall clock differs by more than 45 seconds.',
  );
  return BigInt(Math.max(closeTime, wallTime)) * 1_000_000n;
}

export class VaultSimulationError extends PublicError {
  constructor(readonly code: number) {
    super(`Vault simulation rejected with Error(Contract, #${code}).`);
  }
}

export function simulationError(error: string): PublicError {
  // Only the root HostError counts. Never accept a nested diagnostic/HTTP error as a negative-test pass.
  const match = /^HostError: Error\(Contract, #(\d+)\)(?:\s|$)/.exec(
    error.trim(),
  );
  return match
    ? new VaultSimulationError(Number(match[1]))
    : new PublicError(
        'Simulation failed (non-contract or unclassified error; raw details withheld).',
      );
}

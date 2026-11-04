import { randomUUID } from 'node:crypto';
import {
  closeSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

import type { Keypair, Transaction } from '@stellar/stellar-sdk';
import {
  Address,
  BASE_FEE,
  Contract,
  contract,
  Networks,
  rpc,
  scValToNative,
  TransactionBuilder,
  xdr,
} from '@stellar/stellar-sdk';

import { simulationError } from '../../libs/soroban/testnet-safety';
import type { TestnetEnv } from './testnet-env';
import {
  assertTestnet,
  check,
  MAX_UPGRADE_FEE_STROOPS,
  MAX_UPLOAD_FEE_STROOPS,
  POLL_TIMEOUT_MS,
  PublicError,
  testnetCallFeeCap,
  TX_TIMEOUT_SECONDS,
} from './testnet-env';

export const BACKEND_DIR = resolve(__dirname, '../../..');
export const REPO_DIR = resolve(BACKEND_DIR, '..');
export const STATE_DIR = resolve(BACKEND_DIR, '.contracts-testnet');
export const MANIFEST_PATH = resolve(
  REPO_DIR,
  'contracts/deployments/testnet.json',
);

export function json(value: unknown): string {
  return (
    JSON.stringify(
      value,
      (_key, item) => (typeof item === 'bigint' ? item.toString() : item),
      2,
    ) + '\n'
  );
}

export function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

/** Explicitly public data only. Persist before send so an ambiguous timeout cannot double-spend. */
export function writePublicJson(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  const temp = `${path}.${randomUUID()}.tmp`;
  const fd = openSync(temp, 'wx', 0o600);
  try {
    writeFileSync(fd, json(value));
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  renameSync(temp, path);
  // Persist the directory entry too: a power loss must not erase a pre-send hash.
  const directory = openSync(dirname(path), 'r');
  try {
    fsyncSync(directory);
  } finally {
    closeSync(directory);
  }
}

export async function withScriptLock(work: () => Promise<void>): Promise<void> {
  mkdirSync(STATE_DIR, { recursive: true, mode: 0o700 });
  const path = resolve(STATE_DIR, 'scripts.lock');
  let fd: number;
  try {
    fd = openSync(path, 'wx', 0o600);
  } catch {
    throw new PublicError(
      'Another contract script or stale scripts.lock exists. Reconcile public journals before removing the lock.',
    );
  }
  try {
    await work();
  } finally {
    closeSync(fd);
    unlinkSync(path);
  }
}

export type Receipt = {
  hash: string;
  url: string;
  source: string;
  status: 'PENDING' | 'SUCCESS' | 'FAILED';
  sourceAccountAuth: number;
  feeStroops: string;
  ledger?: number;
  returnValueXdr?: string;
};

type JournalState = {
  version: 1;
  runId: string;
  identity: string;
  complete: boolean;
  transactions: Record<string, Receipt>;
};

export class Journal {
  readonly state: JournalState;
  constructor(
    readonly path: string,
    identity: string,
    fresh = false,
  ) {
    const previous = existsSync(path)
      ? readJson<JournalState>(path)
      : undefined;
    if (fresh && previous) {
      check(
        previous.complete,
        'Cannot start fresh while the previous run is incomplete; reconcile its receipts first.',
      );
      writePublicJson(`${path}.${previous.runId}.archive`, previous);
    }
    this.state =
      previous && !fresh
        ? previous
        : {
            version: 1,
            runId: randomUUID(),
            identity,
            complete: false,
            transactions: {},
          };
    check(
      this.state.version === 1 && this.state.identity === identity,
      'Journal identity mismatch; do not reuse it with different accounts, WASM or network settings.',
    );
    this.flush();
  }
  flush(): void {
    writePublicJson(this.path, this.state);
  }
  complete(): void {
    this.state.complete = true;
    this.flush();
  }
}

export {
  simulationError,
  VaultSimulationError,
} from '../../libs/soroban/testnet-safety';

export class TestnetRpc {
  private readonly clients = new Map<string, contract.Client>();
  constructor(
    readonly env: TestnetEnv,
    readonly journal?: Journal,
  ) {}

  async client(id: string): Promise<contract.Client> {
    if (!this.clients.has(id)) {
      this.clients.set(
        id,
        await contract.Client.from({
          contractId: id,
          rpcUrl: this.env.rpcUrl,
          server: this.env.server,
          networkPassphrase: Networks.TESTNET,
          publicKey: this.env.admin.publicKey(),
        }),
      );
    }
    return this.clients.get(id)!;
  }

  async operation(
    id: string,
    method: string,
    args: object,
  ): Promise<xdr.Operation> {
    const client = await this.client(id);
    return new Contract(id).call(
      method,
      ...client.spec.funcArgsToScVals(method, args),
    );
  }

  private async transaction(source: string, operations: xdr.Operation[]) {
    const account = await this.env.server.getAccount(source);
    const builder = new TransactionBuilder(account, {
      fee: BASE_FEE,
      networkPassphrase: Networks.TESTNET,
    });
    operations.forEach((operation) => builder.addOperation(operation));
    return builder.setTimeout(TX_TIMEOUT_SECONDS).build();
  }

  private async simulate(source: string, operation: xdr.Operation) {
    const tx = await this.transaction(source, [operation]);
    const result = await this.env.server.simulateTransaction(tx);
    if (rpc.Api.isSimulationError(result)) throw simulationError(result.error);
    check(
      rpc.Api.isSimulationSuccess(result) &&
        !rpc.Api.isSimulationRestore(result),
      'Simulation requires restoration or did not succeed; no automatic restore spending.',
    );
    return { tx, result };
  }

  async read<T>(
    id: string,
    method: string,
    args: object = {},
    source = this.env.admin.publicKey(),
  ): Promise<T> {
    const { result } = await this.simulate(
      source,
      await this.operation(id, method, args),
    );
    check(result.result, 'Simulation omitted its return value.');
    return scValToNative(result.result.retval) as T;
  }

  async invoke<T>(
    label: string,
    signer: Keypair,
    id: string,
    method: string,
    args: object,
    requireAuth = true,
  ): Promise<T> {
    const result = await this.send(
      label,
      signer,
      [await this.operation(id, method, args)],
      true,
      requireAuth,
    );
    check(result, 'Confirmed invocation omitted its return value.');
    return scValToNative(result) as T;
  }

  async send(
    label: string,
    signer: Keypair,
    operations: xdr.Operation[],
    soroban: boolean,
    requireAuth = false,
    approvedUpgrade?: { vault: string; wasmHash: string },
  ): Promise<xdr.ScVal | undefined> {
    check(this.journal, 'Read-only RPC client cannot submit transactions.');
    const prior = this.journal.state.transactions[label];
    if (prior) return this.confirm(label, prior); // NEVER build/resend a replacement for a recorded hash.
    check(!this.journal.state.complete, 'This journal is already complete.');
    let tx: Transaction;
    let authCount = 0;
    if (soroban) {
      check(
        operations.length === 1,
        'Soroban transactions must have exactly one operation.',
      );
      const simulated = await this.simulate(signer.publicKey(), operations[0]);
      const auth = simulated.result.result?.auth ?? [];
      check(
        auth.every(
          (entry) =>
            entry.credentials.type === 'sorobanCredentialsSourceAccount',
        ),
        'Non-source-account auth is forbidden by these scripts.',
      );
      authCount = auth.length;
      check(
        !requireAuth || authCount > 0,
        'Expected source-account authorization was not recorded.',
      );
      // SDK prepare step with the already checked simulation; no implicit signAndSend retries.
      tx = rpc.assembleTransaction(simulated.tx, simulated.result).build();
    } else {
      tx = await this.transaction(signer.publicKey(), operations);
    }
    const isWasmUpload =
      operations.length === 1 &&
      operations[0].body.type === 'invokeHostFunction' &&
      operations[0].body.value.hostFunction.type ===
        'hostFunctionTypeUploadContractWasm';
    if (approvedUpgrade) {
      const body = operations[0]?.body;
      check(
        soroban &&
          requireAuth &&
          label === 'upgrade-vault' &&
          operations.length === 1 &&
          signer.publicKey() === this.env.admin.publicKey() &&
          body?.type === 'invokeHostFunction' &&
          body.value.hostFunction.type === 'hostFunctionTypeInvokeContract',
        'Upgrade fee approval does not match an admin contract invocation.',
      );
      const call = body.value.hostFunction.value;
      check(
        Address.fromScAddress(call.contractAddress).toString() ===
          approvedUpgrade.vault &&
          call.functionName.toString() === 'upgrade' &&
          call.args.length === 1 &&
          call.args[0].type === 'scvBytes' &&
          /^[a-f0-9]{64}$/.test(approvedUpgrade.wasmHash) &&
          Buffer.from(scValToNative(call.args[0])).toString('hex') ===
            approvedUpgrade.wasmHash,
        'Upgrade fee approval target/WASM mismatch.',
      );
    }
    const feeCap = approvedUpgrade
      ? MAX_UPGRADE_FEE_STROOPS
      : isWasmUpload
        ? MAX_UPLOAD_FEE_STROOPS
        : testnetCallFeeCap();
    check(
      BigInt(tx.fee) > 0n && BigInt(tx.fee) <= feeCap,
      approvedUpgrade
        ? 'Prepared vault upgrade exceeds the approved 10 XLM fee cap.'
        : isWasmUpload
          ? 'Prepared WASM upload exceeds the hard 5 XLM fee cap.'
          : `Prepared transaction exceeds the hard ${feeCap / 10_000_000n} XLM fee cap.`,
    );
    check(
      tx.source === signer.publicKey(),
      'Transaction source does not match signer.',
    );
    const now = Math.floor(Date.now() / 1000);
    const maxTime = Number(tx.timeBounds?.maxTime);
    check(
      maxTime > now && maxTime <= now + TX_TIMEOUT_SECONDS,
      'Missing, expired or excessive transaction time bound.',
    );
    await assertTestnet(this.env.server);
    tx.sign(signer);
    check(
      tx.signatures.length === 1 &&
        signer.verify(tx.hash(), tx.signatures[0].signature),
      'Source-account transaction signature verification failed.',
    );
    const hash = Buffer.from(tx.hash()).toString('hex');
    const receipt: Receipt = {
      hash,
      url: `https://stellar.expert/explorer/testnet/tx/${hash}`,
      source: signer.publicKey(),
      status: 'PENDING',
      sourceAccountAuth: authCount,
      feeStroops: tx.fee,
    };
    this.journal.state.transactions[label] = receipt;
    this.journal.flush(); // Crash before/after send is deliberately fail-closed on rerun.
    console.log(`${label}: ${receipt.url}`);
    try {
      const sent = await this.env.server.sendTransaction(tx);
      check(sent.hash === hash, 'RPC returned a different transaction hash.');
      // PENDING/DUPLICATE are not success; ERROR/TRY_AGAIN_LATER may be ambiguous too.
    } catch {
      // Do not log transport errors or resend. The known hash is the only safe reconciliation key.
    }
    return this.confirm(label, receipt);
  }

  private async confirm(
    label: string,
    receipt: Receipt,
  ): Promise<xdr.ScVal | undefined> {
    if (receipt.status === 'SUCCESS')
      return receipt.returnValueXdr
        ? xdr.ScVal.fromXDR(receipt.returnValueXdr, 'base64')
        : undefined;
    check(
      receipt.status !== 'FAILED',
      `${label} previously FAILED; inspect ${receipt.url}.`,
    );
    const deadline = Date.now() + POLL_TIMEOUT_MS;
    while (Date.now() < deadline) {
      let result: rpc.Api.GetTransactionResponse;
      try {
        result = await this.env.server.getTransaction(receipt.hash);
      } catch {
        await sleep(2000);
        continue;
      }
      if (result.status === rpc.Api.GetTransactionStatus.SUCCESS) {
        receipt.status = 'SUCCESS';
        receipt.ledger = result.ledger;
        receipt.returnValueXdr = result.returnValue?.toXDR('base64');
        this.journal.flush();
        return result.returnValue;
      }
      if (result.status === rpc.Api.GetTransactionStatus.FAILED) {
        receipt.status = 'FAILED';
        receipt.ledger = result.ledger;
        this.journal.flush();
        throw new PublicError(
          `${label} FAILED; inspect ${receipt.url}. No automatic retry.`,
        );
      }
      await sleep(2000);
    }
    throw new PublicError(
      `${label} is unresolved: ${receipt.url}. Hash retained; no replacement will be submitted. Reconcile before any fresh run.`,
    );
  }

  async contractExists(id: string): Promise<boolean> {
    const key = xdr.LedgerKey.contractData(
      new xdr.LedgerKeyContractData({
        contract: new Address(id).toScAddress(),
        key: xdr.ScVal.scvLedgerKeyContractInstance(),
        durability: xdr.ContractDataDurability.persistent,
      }),
    );
    return (await this.env.server.getLedgerEntries(key)).entries.length === 1;
  }
}

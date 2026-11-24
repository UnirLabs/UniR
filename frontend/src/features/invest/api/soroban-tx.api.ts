import {
  BASE_FEE,
  Operation,
  rpc,
  scValToNative,
  TransactionBuilder,
  type Asset,
  type Transaction,
  type xdr
} from "@stellar/stellar-sdk";

import { contractsConfig } from "@/config/contracts.config";
import { env } from "@/env";

import { signTransaction } from "@/lib/stellar-wallet";

import {
  assertFeeCap,
  buildVaultInvocation,
  CLASSIC_FEE,
  toHex,
  transactionResultCode,
  TX_TIMEOUT_SECONDS,
  type VaultMethod
} from "@/features/invest/lib/vault-tx";
import { assertWalletNetwork } from "@/features/invest/lib/wallet-network";
import { vaultErrorMessage } from "@/features/vault/lib/vault-errors";

export const investorRpc = new rpc.Server(env.NEXT_PUBLIC_STELLAR_RPC_URL, { timeout: 20_000 });
const POLL_ATTEMPTS = 60; // ~1 s each

export type TxStage = "restoring" | "preparing" | "signing" | "submitting" | "confirming";
type TxHooks = {
  onStage?: (stage: TxStage) => void;
  /** Called with the final hash BEFORE send so an unknown outcome is never resent. */
  onSubmitted?: (hash: string, purpose: "restore" | "main") => void;
  /** Fee ceiling the investor explicitly accepted; defaults to 2 XLM, clamped to 10 XLM. */
  feeLimit?: bigint;
};
export type TxResult = {
  hash: string;
  status: "SUCCESS" | "FAILED" | "REJECTED" | "PENDING";
  ledger?: number;
  returnValue?: xdr.ScVal;
  reason?: string;
};
type VaultQuote = {
  value: unknown;
  returnValue: xdr.ScVal;
  restoreRequired: boolean;
  estimatedFee: bigint;
  ledger: number;
};

export async function assertRpcNetwork(): Promise<void> {
  if (env.NEXT_PUBLIC_STELLAR_NETWORK !== "TESTNET") {
    throw new Error("Investing is only available on Stellar Testnet.");
  }
  const network = await investorRpc.getNetwork();
  if (network.passphrase !== contractsConfig.networkPassphrase) {
    throw new Error("Network mismatch: the vault is deployed on Stellar Testnet.");
  }
}

async function simulate(address: string, method: VaultMethod, args: xdr.ScVal[]) {
  const account = await investorRpc.getAccount(address);
  const simulation = await investorRpc.simulateTransaction(
    buildVaultInvocation(account, method, args)
  );
  if (rpc.Api.isSimulationError(simulation)) throw new Error(simulation.error);
  if (!rpc.Api.isSimulationSuccess(simulation) || !simulation.result) {
    throw new Error("No data returned. Please try again.");
  }
  return simulation;
}

/** Unsigned quote: the exact contract return value at the current ledger. */
export async function quoteVaultCall(
  address: string,
  method: VaultMethod,
  args: xdr.ScVal[]
): Promise<VaultQuote> {
  try {
    await assertRpcNetwork();
    const simulation = await simulate(address, method, args);
    const restoreRequired = rpc.Api.isSimulationRestore(simulation);
    const restoreFee = restoreRequired ? BigInt(simulation.restorePreamble.minResourceFee) : 0n;
    return {
      value: scValToNative(simulation.result!.retval),
      returnValue: simulation.result!.retval,
      restoreRequired,
      estimatedFee: BigInt(BASE_FEE) + BigInt(simulation.minResourceFee) + restoreFee,
      ledger: simulation.latestLedger
    };
  } catch (error) {
    throw new Error(vaultErrorMessage(error), { cause: error });
  }
}

async function signAndSend(
  transaction: Transaction,
  address: string,
  hooks: TxHooks,
  purpose: "restore" | "main"
): Promise<TxResult> {
  assertFeeCap(transaction.fee, hooks.feeLimit);
  await assertWalletNetwork();
  hooks.onStage?.("signing");
  const signedXdr = await signTransaction(
    transaction.toXDR(),
    contractsConfig.networkPassphrase,
    address
  );
  const signed = TransactionBuilder.fromXDR(signedXdr, contractsConfig.networkPassphrase);
  const hash = toHex(transaction.hash());
  if (toHex(signed.hash()) !== hash || signed.signatures.length === 0) {
    throw new Error("The wallet returned a different or unsigned transaction. Nothing was sent.");
  }
  hooks.onSubmitted?.(hash, purpose);
  hooks.onStage?.("submitting");
  try {
    const sent = await investorRpc.sendTransaction(signed);
    if (sent.status === "ERROR") {
      return { hash, status: "REJECTED", reason: transactionResultCode(sent.errorResult) };
    }
    if (sent.status === "TRY_AGAIN_LATER") {
      return { hash, status: "REJECTED", reason: "network busy (TRY_AGAIN_LATER)" };
    }
  } catch {
    // Transport failure: the outcome is unknown. Poll the recorded hash; never resend.
  }
  hooks.onStage?.("confirming");
  const final = await investorRpc.pollTransaction(hash, { attempts: POLL_ATTEMPTS });
  if (final.status === rpc.Api.GetTransactionStatus.SUCCESS) {
    return { hash, status: "SUCCESS", ledger: final.ledger, returnValue: final.returnValue };
  }
  if (final.status === rpc.Api.GetTransactionStatus.FAILED) {
    return {
      hash,
      status: "FAILED",
      ledger: final.ledger,
      reason: transactionResultCode(final.resultXdr)
    };
  }
  return { hash, status: "PENDING" };
}

async function restoreFootprint(
  address: string,
  preamble: rpc.Api.SimulateTransactionRestoreResponse["restorePreamble"],
  hooks: TxHooks
): Promise<void> {
  hooks.onStage?.("restoring");
  const account = await investorRpc.getAccount(address);
  const fee = BigInt(BASE_FEE) + BigInt(preamble.minResourceFee);
  const transaction = new TransactionBuilder(account, {
    fee: assertFeeCap(fee, hooks.feeLimit).toString(),
    networkPassphrase: contractsConfig.networkPassphrase
  })
    .setSorobanData(preamble.transactionData.build())
    .addOperation(Operation.restoreFootprint({}))
    .setTimeout(TX_TIMEOUT_SECONDS)
    .build();
  const result = await signAndSend(transaction, address, hooks, "restore");
  if (result.status !== "SUCCESS") {
    throw new Error(
      `Restoring archived vault data did not complete (${result.status}). Check ${result.hash} on the explorer before retrying.`
    );
  }
}

/**
 * Simulate → (restore) → prepare → fee cap → wallet sign → send → poll.
 * `buildArgs` is called for each simulation so the mock price payload is always fresh.
 */
export async function executeVaultCall(
  address: string,
  method: VaultMethod,
  buildArgs: () => Promise<xdr.ScVal[]> | xdr.ScVal[],
  hooks: TxHooks = {}
): Promise<TxResult> {
  await assertRpcNetwork();
  await assertWalletNetwork();
  hooks.onStage?.("preparing");
  const simulation = await simulate(address, method, await buildArgs());
  if (rpc.Api.isSimulationRestore(simulation)) {
    await restoreFootprint(address, simulation.restorePreamble, hooks);
    hooks.onStage?.("preparing");
  }
  const account = await investorRpc.getAccount(address);
  const prepared = await investorRpc.prepareTransaction(
    buildVaultInvocation(account, method, await buildArgs())
  );
  return signAndSend(prepared, address, hooks, "main");
}

/** One classic transaction adding every missing trustline (no Soroban resources). */
export async function addTrustlines(
  address: string,
  assets: Asset[],
  hooks: TxHooks = {}
): Promise<TxResult> {
  if (!assets.length) throw new Error("No trustlines to add.");
  await assertRpcNetwork();
  hooks.onStage?.("preparing");
  const account = await investorRpc.getAccount(address);
  const builder = new TransactionBuilder(account, {
    fee: CLASSIC_FEE,
    networkPassphrase: contractsConfig.networkPassphrase
  });
  for (const asset of assets) builder.addOperation(Operation.changeTrust({ asset }));
  return signAndSend(builder.setTimeout(TX_TIMEOUT_SECONDS).build(), address, hooks, "main");
}

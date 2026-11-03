import {
  Account,
  BASE_FEE,
  Contract,
  rpc,
  scValToNative,
  TransactionBuilder,
  type xdr
} from "@stellar/stellar-sdk";

import { contractsConfig } from "@/config/contracts.config";
import { env } from "@/env";

import { vaultErrorMessage } from "@/features/vault/lib/vault-errors";

const server = new rpc.Server(env.NEXT_PUBLIC_STELLAR_RPC_URL, { timeout: 15000 });

/** Simulation only. This module has no signer, send, restore or prepare path. */
export async function simulateRead(contractId: string, method: string, args: xdr.ScVal[] = []) {
  if (env.NEXT_PUBLIC_STELLAR_NETWORK !== "TESTNET") {
    throw new Error("Live Week 1 reads are disabled outside TESTNET.");
  }
  try {
    const network = await server.getNetwork();
    if (network.passphrase !== contractsConfig.networkPassphrase) {
      throw new Error("RPC network mismatch: the Week 1 deployment requires Stellar Testnet.");
    }
    const transaction = new TransactionBuilder(new Account(contractsConfig.sourceAccount, "0"), {
      fee: BASE_FEE,
      networkPassphrase: contractsConfig.networkPassphrase
    })
      .addOperation(new Contract(contractId).call(method, ...args))
      .setTimeout(30)
      .build();
    const result = await server.simulateTransaction(transaction);
    if (rpc.Api.isSimulationError(result)) throw new Error(result.error);
    if (rpc.Api.isSimulationRestore(result)) {
      throw new Error(
        "The deployment needs restoration. This read-only demo cannot restore it; contact the operator."
      );
    }
    if (!rpc.Api.isSimulationSuccess(result) || !result.result) {
      throw new Error("RPC returned no simulation value. Retry or verify the testnet deployment.");
    }
    return {
      value: scValToNative(result.result.retval) as unknown,
      ledger: result.latestLedger,
      readAt: Date.now()
    };
  } catch (error) {
    throw new Error(vaultErrorMessage(error), { cause: error });
  }
}

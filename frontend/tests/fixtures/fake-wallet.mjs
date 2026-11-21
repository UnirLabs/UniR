// Test double for src/lib/stellar-wallet.ts (the real kit needs a browser).
import { TransactionBuilder } from "@stellar/stellar-sdk";

export const wallet = { signer: null, passphrase: null, calls: [], override: null };

export const signTransaction = async (xdr, passphrase, address) => {
  wallet.calls.push({ xdr, passphrase, address });
  if (wallet.override) return wallet.override(xdr, passphrase);
  const tx = TransactionBuilder.fromXDR(xdr, passphrase);
  tx.sign(wallet.signer);
  return tx.toXDR();
};
export const getWalletNetwork = async () => wallet.passphrase;
export const connectWallet = async () => wallet.signer.publicKey();
export const disconnectWallet = async () => {};

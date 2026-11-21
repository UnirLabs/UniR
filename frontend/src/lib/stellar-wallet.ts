"use client";

import { Networks, StellarWalletsKit } from "@creit-tech/stellar-wallets-kit";
import { AlbedoModule } from "@creit-tech/stellar-wallets-kit/modules/albedo";
import { HanaModule } from "@creit-tech/stellar-wallets-kit/modules/hana";
import { LobstrModule } from "@creit-tech/stellar-wallets-kit/modules/lobstr";
import { RabetModule } from "@creit-tech/stellar-wallets-kit/modules/rabet";
import { VarialModule } from "@creit-tech/stellar-wallets-kit/modules/varial";
import { xBullModule } from "@creit-tech/stellar-wallets-kit/modules/xbull";
import { StrKey } from "@stellar/stellar-sdk";

import { env } from "@/env";

const network = env.NEXT_PUBLIC_STELLAR_NETWORK === "PUBLIC" ? Networks.PUBLIC : Networks.TESTNET;

let isInitialized = false;

const ensureInitialized = (): void => {
  if (typeof window === "undefined") {
    throw new Error("Stellar wallet access is only available in the browser.");
  }

  if (isInitialized) {
    return;
  }

  StellarWalletsKit.init({
    modules: [
      // Varial is the renamed Freighter wallet (kit 2.8 aliases modules/freighter to it).
      new VarialModule(),
      new AlbedoModule(),
      new LobstrModule(),
      new RabetModule(),
      new xBullModule(),
      new HanaModule()
    ],
    network,
    authModal: {
      hideUnsupportedWallets: true,
      showInstallLabel: true
    }
  });
  isInitialized = true;
};

export const connectWallet = async (): Promise<string> => {
  ensureInitialized();
  const { address } = await StellarWalletsKit.authModal();

  if (!address || !StrKey.isValidEd25519PublicKey(address)) {
    throw new Error("The wallet returned an invalid Stellar address.");
  }

  return address;
};

/** Passphrase reported by the selected wallet, or null when the wallet cannot report it. */
export const getWalletNetwork = async (): Promise<string | null> => {
  ensureInitialized();
  try {
    const { networkPassphrase } = await StellarWalletsKit.getNetwork();
    return networkPassphrase || null;
  } catch {
    return null;
  }
};

export const signTransaction = async (
  xdr: string,
  networkPassphrase: string,
  address: string
): Promise<string> => {
  ensureInitialized();
  const { signedTxXdr } = await StellarWalletsKit.signTransaction(xdr, {
    address,
    networkPassphrase
  });

  if (!signedTxXdr) {
    throw new Error("The wallet did not return a signed transaction.");
  }

  return signedTxXdr;
};

export const disconnectWallet = async (): Promise<void> => {
  if (!isInitialized || typeof window === "undefined") {
    return;
  }

  await StellarWalletsKit.disconnect();
};

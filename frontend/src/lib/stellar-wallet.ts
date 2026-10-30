"use client";

import { Networks, StellarWalletsKit } from "@creit-tech/stellar-wallets-kit";
import { AlbedoModule } from "@creit-tech/stellar-wallets-kit/modules/albedo";
import { FreighterModule } from "@creit-tech/stellar-wallets-kit/modules/freighter";
import { HanaModule } from "@creit-tech/stellar-wallets-kit/modules/hana";
import { LobstrModule } from "@creit-tech/stellar-wallets-kit/modules/lobstr";
import { RabetModule } from "@creit-tech/stellar-wallets-kit/modules/rabet";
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
      new FreighterModule(),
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

export const signChallenge = async (
  transaction: string,
  networkPassphrase: string,
  address: string
): Promise<string> => {
  ensureInitialized();
  const { signedTxXdr } = await StellarWalletsKit.signTransaction(transaction, {
    address,
    networkPassphrase
  });

  if (!signedTxXdr) {
    throw new Error("The wallet did not return a signed challenge.");
  }

  return signedTxXdr;
};

export const disconnectWallet = async (): Promise<void> => {
  if (!isInitialized || typeof window === "undefined") {
    return;
  }

  await StellarWalletsKit.disconnect();
};

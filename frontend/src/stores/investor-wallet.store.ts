import { create } from "zustand";
import { StrKey } from "@stellar/stellar-sdk";

/** Public address only; the wallet kit keeps its own selected-module state. No secrets. */
const STORAGE_KEY = "unir.investor-wallet";

type InvestorWalletState = {
  address: string | null;
  hydrated: boolean;
};

export const useInvestorWalletStore = create<InvestorWalletState>(() => ({
  address: null,
  hydrated: false
}));

export const hydrateInvestorWallet = (): void => {
  if (useInvestorWalletStore.getState().hydrated) return;
  let address: string | null = null;
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    address = stored && StrKey.isValidEd25519PublicKey(stored) ? stored : null;
  } catch {
    address = null;
  }
  useInvestorWalletStore.setState({ address, hydrated: true });
};

export const setInvestorAddress = (address: string | null): void => {
  try {
    if (address) window.localStorage.setItem(STORAGE_KEY, address);
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage may be unavailable (private mode); keep the in-memory session.
  }
  useInvestorWalletStore.setState({ address, hydrated: true });
};

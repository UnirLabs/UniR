import { vaultErrorMessage } from "@/features/vault/lib/vault-errors";

const walletPatterns: [RegExp, string][] = [
  [
    /user (declined|rejected|denied)|rejected by (the )?user|request (was )?(declined|rejected|denied)|cancel(l)?ed by (the )?user|closed the modal|"code":\s*-4\b/i,
    "You cancelled the request in your wallet. Nothing was submitted."
  ],
  [
    /different network|network (mismatch|passphrase)|wrong network/i,
    "Your wallet is on a different network. Switch it to Stellar Testnet."
  ],
  [
    /not (installed|available)|no wallet|extension.*not found/i,
    "Install or unlock a Stellar wallet such as Varial (formerly Freighter)."
  ],
  [/txBAD_SEQ/, "Your account sequence changed. Refresh and try again."],
  [
    /txINSUFFICIENT_BALANCE|txINSUFFICIENT_FEE/,
    "Not enough XLM to pay the network fee. Fund the account with Friendbot."
  ],
  [/op_no_trust|trustline (is )?missing|TrustlineMissing/i, "A required trustline is missing."],
  [/op_low_reserve/, "Not enough XLM for the new trustline reserve (0.5 XLM each)."],
  [/Account not found/i, "This account does not exist on Testnet yet. Fund it with Friendbot."],
  [/txTOO_LATE|txTOO_EARLY/, "The transaction expired before it was submitted. Try again."]
];

/** Human-readable, bounded message for wallet, network and contract failures. */
export function txErrorMessage(error: unknown): string {
  // Wallet kits reject with plain `{ code, message }` objects, not Error instances.
  const message =
    error instanceof Error
      ? error.message
      : error && typeof error === "object" && "message" in error
        ? String(error.message)
        : String(error ?? "");
  const cause = error instanceof Error && error.cause instanceof Error ? error.cause.message : "";
  const text = `${message} ${cause} ${safeJson(error)}`;
  for (const [pattern, friendly] of walletPatterns) if (pattern.test(text)) return friendly;
  return vaultErrorMessage(error instanceof Error ? error : new Error(message || "Unknown error"));
}

function safeJson(value: unknown): string {
  if (!value || typeof value !== "object" || value instanceof Error) return "";
  try {
    return JSON.stringify(value).slice(0, 500);
  } catch {
    return "";
  }
}

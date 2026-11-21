const messages: Record<number, string> = {
  1: "The vault configuration is invalid.",
  2: "The contract rejected an invalid amount.",
  3: "The vault is paused.",
  4: "The oracle rejected the price update. Please try again.",
  5: "The price update is missing a configured feed.",
  6: "The contract rejected a price or exponent.",
  7: "The price is stale. Refresh and check your system clock.",
  8: "The price is in the future. Check your system clock.",
  9: "The price timestamp is older than the vault’s last update. Check your clock and retry later.",
  10: "The contract rejected an arithmetic overflow.",
  11: "The contract rejected slippage or rounding loss.",
  12: "The vault has insufficient idle USDC liquidity.",
  13: "The account has insufficient shares.",
  14: "The update contains duplicate feeds.",
  15: "Basket execution is not configured on the vault.",
  16: "This swap intent was already executed.",
  17: "The swap is not valid for this basket.",
  18: "The swap would breach the vault’s USDC reserve.",
  19: "The swap did not deliver the expected balance change."
};

export function vaultErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const match = /Error\(Contract,\s*#(\d+)\)/.exec(message);
  if (match) return messages[Number(match[1])] ?? "The contract rejected the read.";
  if (/MissingValue|Storage.*(missing|archiv)|not found|does not exist/i.test(message)) {
    return "Vault data is unavailable or archived. Please try again later.";
  }
  return message.length < 350 ? message : "Couldn't read vault data. Please try again.";
}

const messages: Record<number, string> = {
  1: "The vault configuration is invalid.",
  2: "The contract rejected an invalid amount.",
  3: "The vault is paused.",
  4: "The oracle rejected the mock update. Check the deployed mock oracle.",
  5: "The price update is missing a configured feed.",
  6: "The contract rejected a price or exponent.",
  7: "The mock price is stale. Refresh and check your system clock.",
  8: "The mock price is in the future. Check your system clock.",
  9: "The mock timestamp is older than the vault’s last update. Check your clock and retry later.",
  10: "The contract rejected an arithmetic overflow.",
  11: "The contract rejected slippage or rounding loss.",
  12: "The vault has insufficient idle USDC liquidity.",
  13: "The account has insufficient shares.",
  14: "The update contains duplicate feeds."
};

export function vaultErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const match = /Error\(Contract,\s*#(\d+)\)/.exec(message);
  if (match) return messages[Number(match[1])] ?? "The contract rejected the read.";
  if (/MissingValue|Storage.*(missing|archiv)|not found|does not exist/i.test(message)) {
    return "Deployment data is unavailable or archived. Testnet may have reset; ask the operator to verify the deployment. No restoration was submitted.";
  }
  return message.length < 350
    ? message
    : "RPC simulation failed. Retry or check the testnet deployment.";
}

/** Exact decimal formatting. Never convert chain amounts to floating-point numbers. */
export function formatUnits(value: bigint, decimals = 7): string {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 18)
    throw new RangeError("Invalid decimals");
  const sign = value < 0n ? "-" : "";
  const digits = (value < 0n ? -value : value).toString().padStart(decimals + 1, "0");
  if (decimals === 0) return sign + digits;
  const fraction = digits.slice(-decimals).replace(/0+$/, "");
  return sign + digits.slice(0, -decimals) + (fraction ? "." + fraction : "");
}

export function formatPrice(price: bigint, exponent: number): string {
  if (!Number.isInteger(exponent) || Math.abs(exponent) > 18)
    throw new RangeError("Invalid exponent");
  return exponent < 0
    ? formatUnits(price, -exponent)
    : (price * 10n ** BigInt(exponent)).toString();
}

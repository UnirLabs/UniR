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

/**
 * Rounded, thousands-grouped display string (e.g. `1,622.84`) using exact bigint rounding
 * (half away from zero). Display only; never parse the result back into an amount.
 */
export function formatDisplayUnits(value: bigint, decimals = 7, fractionDigits = 2): string {
  if (!Number.isInteger(fractionDigits) || fractionDigits < 0 || fractionDigits > 18)
    throw new RangeError("Invalid fraction digits");
  const negative = value < 0n;
  let abs = negative ? -value : value;
  if (fractionDigits < decimals) {
    const factor = 10n ** BigInt(decimals - fractionDigits);
    abs = (abs + factor / 2n) / factor;
  } else if (fractionDigits > decimals) {
    abs *= 10n ** BigInt(fractionDigits - decimals);
  }
  const digits = abs.toString().padStart(fractionDigits + 1, "0");
  const whole = digits
    .slice(0, digits.length - fractionDigits)
    .replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const fraction = fractionDigits ? "." + digits.slice(-fractionDigits) : "";
  return (negative && abs !== 0n ? "-" : "") + whole + fraction;
}

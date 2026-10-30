const STELLAR_DECIMAL_PLACES = 7;
const STELLAR_ATOMIC_UNITS = 10_000_000n;
const ATOMIC_AMOUNT_PATTERN = /^-?\d+$/;
const DECIMAL_AMOUNT_PATTERN = /^(-?)(\d+)(?:\.(\d+))?$/;

/**
 * Converts a Stellar amount in its smallest unit to a fixed-point decimal.
 *
 * Stellar's native amounts and seven-decimal SEP-41 amounts are represented as
 * integers on-chain. Keeping the value as a string avoids losing precision to
 * JavaScript's number type.
 */
export function atomicToDecimal(atomicAmount: string): string {
  assertString(atomicAmount, 'atomic amount');

  if (!ATOMIC_AMOUNT_PATTERN.test(atomicAmount)) {
    throw new TypeError(
      'Atomic amount must be a base-10 integer string without whitespace',
    );
  }

  const atomic = BigInt(atomicAmount);
  const negative = atomic < 0n;
  const absolute = negative ? -atomic : atomic;
  const whole = absolute / STELLAR_ATOMIC_UNITS;
  const fraction = (absolute % STELLAR_ATOMIC_UNITS)
    .toString()
    .padStart(STELLAR_DECIMAL_PLACES, '0');

  return `${negative ? '-' : ''}${whole}.${fraction}`;
}

/**
 * Converts a fixed-point decimal Stellar amount to its smallest-unit integer.
 *
 * The input may contain from zero through seven fractional digits. Values are
 * not rounded; a value with more than seven fractional digits is rejected.
 */
export function decimalToAtomic(decimalAmount: string): string {
  assertString(decimalAmount, 'decimal amount');

  const match = DECIMAL_AMOUNT_PATTERN.exec(decimalAmount);

  if (!match) {
    throw new TypeError(
      'Decimal amount must be a base-10 number with an optional fraction',
    );
  }

  const [, sign, whole, fraction = ''] = match;

  if (fraction.length > STELLAR_DECIMAL_PLACES) {
    throw new RangeError(
      `Decimal amount cannot have more than ${STELLAR_DECIMAL_PLACES} fractional digits`,
    );
  }

  const atomic = BigInt(
    `${whole}${fraction.padEnd(STELLAR_DECIMAL_PLACES, '0')}`,
  );

  return `${sign === '-' && atomic !== 0n ? '-' : ''}${atomic}`;
}

/** Alias for the native Stellar name used for XLM amounts. */
export const stroopsToDecimal = atomicToDecimal;

/** Alias for the native Stellar name used for XLM amounts. */
export const decimalToStroops = decimalToAtomic;

export { STELLAR_ATOMIC_UNITS, STELLAR_DECIMAL_PLACES };

function assertString(value: unknown, name: string): asserts value is string {
  if (typeof value !== 'string') {
    throw new TypeError(`${name} must be a string`);
  }
}

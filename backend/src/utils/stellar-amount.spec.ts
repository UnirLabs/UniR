import {
  atomicToDecimal,
  decimalToAtomic,
  decimalToStroops,
  STELLAR_ATOMIC_UNITS,
  STELLAR_DECIMAL_PLACES,
  stroopsToDecimal,
} from '@/utils/stellar-amount';

describe('stellar amount utilities', () => {
  describe('atomicToDecimal', () => {
    it.each([
      ['0', '0.0000000'],
      ['1', '0.0000001'],
      ['10', '0.0000010'],
      ['10000000', '1.0000000'],
      ['12345678', '1.2345678'],
      ['10000001', '1.0000001'],
      ['90071992547409931234567890', '9007199254740993123.4567890'],
      ['-1', '-0.0000001'],
      ['-12345678', '-1.2345678'],
    ])('converts %s atomic units to %s', (atomic, expected) => {
      expect(atomicToDecimal(atomic)).toBe(expected);
    });

    it('normalizes leading zeroes and negative zero', () => {
      expect(atomicToDecimal('0000000010000000')).toBe('1.0000000');
      expect(atomicToDecimal('-0')).toBe('0.0000000');
    });

    it.each(['', ' ', '1 ', ' 1', '1.0', '1e7', '+1', '0x10'])(
      'rejects invalid atomic input %j',
      (atomic) => {
        expect(() => atomicToDecimal(atomic)).toThrow(TypeError);
      },
    );

    it('rejects non-string input at runtime', () => {
      expect(() => atomicToDecimal(1 as unknown as string)).toThrow(TypeError);
    });
  });

  describe('decimalToAtomic', () => {
    it.each([
      ['0', '0'],
      ['0.0', '0'],
      ['0.0000001', '1'],
      ['0.000001', '10'],
      ['1', '10000000'],
      ['1.2', '12000000'],
      ['1.2345678', '12345678'],
      ['1.0000001', '10000001'],
      ['9007199254740993123.4567890', '90071992547409931234567890'],
      ['-0.0000001', '-1'],
      ['-1.2345678', '-12345678'],
      ['-0.0000000', '0'],
    ])('converts %s to %s atomic units', (decimal, expected) => {
      expect(decimalToAtomic(decimal)).toBe(expected);
    });

    it.each([
      '',
      ' ',
      '1 ',
      ' 1',
      '.1',
      '1.',
      '1..0',
      '1e-7',
      '+1',
      '1,0000000',
      '-.1',
    ])('rejects invalid decimal input %j', (decimal) => {
      expect(() => decimalToAtomic(decimal)).toThrow(TypeError);
    });

    it.each(['0.00000001', '1.12345678', '-10.00000001'])(
      'rejects decimal input with more than seven fractional digits: %s',
      (decimal) => {
        expect(() => decimalToAtomic(decimal)).toThrow(RangeError);
      },
    );

    it('rejects non-string input at runtime', () => {
      expect(() => decimalToAtomic(1 as unknown as string)).toThrow(TypeError);
    });
  });

  it('round-trips supported values without floating-point arithmetic', () => {
    const atomicAmounts = [
      '0',
      '1',
      '9999999',
      '10000000',
      '123456789012345678901234567890',
      '-123456789012345678901234567890',
    ];

    for (const atomic of atomicAmounts) {
      expect(decimalToAtomic(atomicToDecimal(atomic))).toBe(
        BigInt(atomic).toString(),
      );
    }
  });

  it('exports the seven-decimal Stellar unit constants', () => {
    expect(STELLAR_DECIMAL_PLACES).toBe(7);
    expect(STELLAR_ATOMIC_UNITS).toBe(10_000_000n);
  });

  it('keeps the stroop aliases equivalent to the generic helpers', () => {
    expect(stroopsToDecimal('12345678')).toBe(atomicToDecimal('12345678'));
    expect(decimalToStroops('1.2345678')).toBe(decimalToAtomic('1.2345678'));
  });
});

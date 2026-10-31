import { encodeLazerPayload, FEEDS, mockPrices } from './lazer-payload';

describe('mock Lazer wire encoder', () => {
  it('matches an independent LE golden vector, including signed values', () => {
    const data = encodeLazerPayload(1n, [
      { feedId: 922, price: -2n, exponent: -5, timestampUs: 1n },
    ]);
    expect(data.toString('hex')).toBe(
      'e4bd474d' +
        '00'.repeat(65) +
        '2900' + // 41-byte payload
        '75d3c79301000000000000000301' +
        '9a0300000300feffffffffffffff04fbff0c010100000000000000',
    );
  });

  it('encodes all four feeds and microsecond timestamps without precision loss', () => {
    const time = 1800000000123456n;
    const data = encodeLazerPayload(time, mockPrices(time));
    expect(data.length).toBe(71 + 14 + 4 * 27);
    expect(data.readUInt32LE(0)).toBe(1296547300);
    expect(data.subarray(4, 69)).toEqual(Buffer.alloc(65));
    expect(data.readUInt16LE(69)).toBe(data.length - 71);
    expect(data.readUInt32LE(71)).toBe(2479346549);
    expect(data.readBigUInt64LE(75)).toBe(time);
    expect([...data.subarray(83, 85)]).toEqual([3, 4]);
    FEEDS.forEach(({ feedId }, index) => {
      const offset = 85 + index * 27;
      expect(data.readUInt32LE(offset)).toBe(feedId);
      expect([...data.subarray(offset + 4, offset + 6)]).toEqual([3, 0]);
      expect(data.readBigInt64LE(offset + 6)).toBe(10000000n);
      expect(data[offset + 14]).toBe(4);
      expect(data.readInt16LE(offset + 15)).toBe(-5);
      expect([...data.subarray(offset + 17, offset + 19)]).toEqual([12, 1]);
      expect(data.readBigUInt64LE(offset + 19)).toBe(time);
    });
  });

  it('preserves per-feed timestamps (including older ones for negative tests)', () => {
    const feeds = mockPrices(1001n);
    feeds[0].timestampUs = 999n;
    const data = encodeLazerPayload(1001n, feeds);
    expect(data.readBigUInt64LE(75)).toBe(1001n);
    expect(data.readBigUInt64LE(104)).toBe(999n);
    expect(data.readBigUInt64LE(131)).toBe(1001n);
  });

  it('supports wire boundary values and empty feeds deterministically', () => {
    const max = (1n << 64n) - 1n;
    const data = encodeLazerPayload(max, [
      {
        feedId: 0xffffffff,
        price: -(1n << 63n),
        exponent: -32768,
        timestampUs: max,
      },
      { feedId: 0, price: (1n << 63n) - 1n, exponent: 32767, timestampUs: 0n },
    ]);
    expect(data.readBigUInt64LE(75)).toBe(max);
    expect(data.readBigInt64LE(91)).toBe(-(1n << 63n));
    expect(encodeLazerPayload(0n, []).length).toBe(85);
  });

  it.each([-1n, 1n << 64n])('rejects invalid u64 timestamps %s', (time) => {
    expect(() => encodeLazerPayload(time, [])).toThrow(RangeError);
    expect(() =>
      encodeLazerPayload(0n, [{ ...mockPrices(0n)[0], timestampUs: time }]),
    ).toThrow(RangeError);
  });

  it.each([
    { feedId: -1 },
    { feedId: 2 ** 32 },
    { feedId: 1.5 },
    { price: 1n << 63n },
    { price: -(1n << 63n) - 1n },
    { exponent: 32768 },
    { exponent: -32769 },
    { exponent: NaN },
  ])('rejects out-of-range feed fields %s', (fields) => {
    expect(() =>
      encodeLazerPayload(0n, [{ ...mockPrices(0n)[0], ...fields }]),
    ).toThrow(RangeError);
  });

  it('rejects feed count overflow, rather than truncating the count', () => {
    expect(() =>
      encodeLazerPayload(0n, Array(256).fill(mockPrices(0n)[0])),
    ).toThrow(RangeError);
  });
});

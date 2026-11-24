/** TESTNET MOCK ONLY. Zero signatures are invalid for a real oracle.
 * Browser port of backend/src/scripts/contracts/lazer-payload.ts.
 */
type LazerFeed = {
  feedId: number;
  price: bigint;
  exponent: number;
  timestampUs: bigint;
};

function integer(value: number, min: number, max: number): void {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new RangeError("Integer outside wire range");
  }
}

function u64(value: bigint): void {
  if (value < 0n || value > 0xffffffffffffffffn) {
    throw new RangeError("Timestamp outside u64 range");
  }
}

/** LE channel-3 payload wrapped in a mock-compatible signed envelope. */
export function encodeLazerPayload(timestampUs: bigint, feeds: readonly LazerFeed[]): Uint8Array {
  u64(timestampUs);
  integer(feeds.length, 0, 255);
  const payloadLength = 14 + feeds.length * 27;
  const bytes = new Uint8Array(71 + payloadLength);
  const envelope = new DataView(bytes.buffer, 0, 71);
  envelope.setUint32(0, 1296547300, true);
  // Bytes 4..67: zero signature; byte 68: recovery ID 0.
  envelope.setUint16(69, payloadLength, true);
  const payload = new DataView(bytes.buffer, 71);
  payload.setUint32(0, 2479346549, true);
  payload.setBigUint64(4, timestampUs, true);
  payload.setUint8(12, 3);
  payload.setUint8(13, feeds.length);
  let offset = 14;
  for (const feed of feeds) {
    integer(feed.feedId, 0, 0xffffffff);
    integer(feed.exponent, -32768, 32767);
    u64(feed.timestampUs);
    if (feed.price < -(1n << 63n) || feed.price >= 1n << 63n) {
      throw new RangeError("Price outside i64 range");
    }
    payload.setUint32(offset, feed.feedId, true);
    payload.setUint8(offset + 4, 3);
    payload.setUint8(offset + 5, 0);
    payload.setBigInt64(offset + 6, feed.price, true);
    payload.setUint8(offset + 14, 4);
    payload.setInt16(offset + 15, feed.exponent, true);
    payload.setUint8(offset + 17, 12);
    payload.setUint8(offset + 18, 1);
    payload.setBigUint64(offset + 19, feed.timestampUs, true);
    offset += 27;
  }
  return bytes;
}

export type PriceOverride = {
  readonly feedId: number;
  readonly price: bigint;
  readonly exponent: number;
};

export function mockPrices(
  timestampUs: bigint,
  feeds: readonly { feedId: number }[],
  snapshot?: { readonly feeds: readonly PriceOverride[] }
): LazerFeed[] {
  const byId = snapshot ? new Map(snapshot.feeds.map((item) => [item.feedId, item])) : null;
  return feeds.map(({ feedId }) => {
    const quoted = byId?.get(feedId);
    return {
      feedId,
      price: quoted ? quoted.price : 10000000n, // $100 fallback at exponent -5.
      exponent: quoted ? quoted.exponent : -5,
      timestampUs
    };
  });
}

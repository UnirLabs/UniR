/** TESTNET MOCK ONLY: zero signatures are intentionally invalid for a real oracle. */
export type LazerFeed = {
  feedId: number;
  price: bigint;
  exponent: number;
  timestampUs: bigint;
};

export const FEEDS = [
  { code: 'AAPL', feedId: 922 },
  { code: 'NVDA', feedId: 1314 },
  { code: 'TSLA', feedId: 1435 },
  { code: 'SPY', feedId: 1398 },
] as const;

function integer(value: number, min: number, max: number): void {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new RangeError('Integer outside wire range');
  }
}

function u64(value: bigint): void {
  if (value < 0n || value > 0xffffffffffffffffn) {
    throw new RangeError('Timestamp outside u64 range');
  }
}

/** Encodes the LE Lazer channel-3 payload and mock-compatible signed envelope. */
export function encodeLazerPayload(
  timestampUs: bigint,
  feeds: readonly LazerFeed[],
): Buffer {
  u64(timestampUs);
  integer(feeds.length, 0, 255);
  // Header: u32 magic, u64 timestamp, u8 channel, u8 feed count.
  // Feed: u32 id, u8 property count, (u8 tag + i64 price),
  // (u8 tag + i16 exponent), (u8 tag + bool + u64 timestamp).
  const payload = Buffer.alloc(14 + feeds.length * 27);
  payload.writeUInt32LE(2479346549, 0);
  payload.writeBigUInt64LE(timestampUs, 4);
  payload[12] = 3;
  payload[13] = feeds.length;
  let offset = 14;
  for (const feed of feeds) {
    integer(feed.feedId, 0, 0xffffffff);
    integer(feed.exponent, -32768, 32767);
    u64(feed.timestampUs);
    if (feed.price < -(1n << 63n) || feed.price >= 1n << 63n) {
      throw new RangeError('Price outside i64 range');
    }
    payload.writeUInt32LE(feed.feedId, offset);
    payload[offset + 4] = 3;
    payload[offset + 5] = 0;
    payload.writeBigInt64LE(feed.price, offset + 6);
    payload[offset + 14] = 4;
    payload.writeInt16LE(feed.exponent, offset + 15);
    payload[offset + 17] = 12;
    payload[offset + 18] = 1;
    payload.writeBigUInt64LE(feed.timestampUs, offset + 19);
    offset += 27;
  }
  const envelope = Buffer.alloc(71);
  envelope.writeUInt32LE(1296547300, 0);
  // Bytes 4..67: zero signature; byte 68: recovery id 0.
  envelope.writeUInt16LE(payload.length, 69);
  return Buffer.concat([envelope, payload]);
}

export function mockPrices(timestampUs: bigint): LazerFeed[] {
  return FEEDS.map(({ feedId }) => ({
    feedId,
    price: 10000000n, // $100 with exponent -5; never a live market quote.
    exponent: -5,
    timestampUs,
  }));
}

export type PricedFeedInput = {
  readonly feedId: number;
  readonly price: bigint;
  readonly exponent: number;
};

export function pricedFeeds(
  timestampUs: bigint,
  snapshot: { readonly feeds: readonly PricedFeedInput[] },
  feeds: readonly { readonly feedId: number }[] = FEEDS,
): LazerFeed[] {
  const byId = new Map<number, PricedFeedInput>();
  for (const feed of snapshot.feeds) {
    if (byId.has(feed.feedId)) {
      throw new RangeError(`Duplicate feed ${feed.feedId} in price snapshot.`);
    }
    byId.set(feed.feedId, feed);
  }
  return feeds.map(({ feedId }) => {
    const entry = byId.get(feedId);
    if (!entry) {
      throw new RangeError(`Missing feed ${feedId} in price snapshot.`);
    }
    return {
      feedId,
      price: entry.price,
      exponent: entry.exponent,
      timestampUs,
    };
  });
}

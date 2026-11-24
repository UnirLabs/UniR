import { contractsConfig } from "@/config/contracts.config";

import { get } from "@/lib/api";

import { OraclePricesSchema, type OraclePrices } from "@/features/vault/schemas/vault.schema";

const MEMO_TTL_MS = 10_000;
const REQUEST_TIMEOUT_MS = 5_000;
const FALLBACK_FIXED_PRICE = 10_000_000n;
const FALLBACK_EXPONENT = -5;

let cached: { snapshot: OraclePrices; expiresAt: number } | null = null;
let inFlight: Promise<OraclePrices> | null = null;

function localFallback(now = Date.now()): OraclePrices {
  const iso = new Date(now).toISOString();
  return {
    source: "fallback",
    fetchedAt: iso,
    feeds: contractsConfig.feeds.map((feed) => ({
      code: feed.code,
      feedId: feed.feedId,
      price: FALLBACK_FIXED_PRICE,
      exponent: FALLBACK_EXPONENT,
      quotedAt: iso,
      stale: true
    }))
  };
}

function hasAllConfiguredFeeds(snapshot: OraclePrices): boolean {
  const ids = new Set(snapshot.feeds.map((feed) => feed.feedId));
  return contractsConfig.feeds.every((feed) => ids.has(feed.feedId));
}

async function fetchSnapshot(): Promise<OraclePrices> {
  try {
    const raw = await get<unknown>("/v1/oracle/prices", { timeout: REQUEST_TIMEOUT_MS });
    const parsed = OraclePricesSchema.parse(raw);
    if (!hasAllConfiguredFeeds(parsed)) {
      throw new Error("Oracle response missing one or more configured feeds.");
    }
    return parsed;
  } catch {
    return localFallback();
  }
}

export async function getMockPrices(): Promise<OraclePrices> {
  const now = Date.now();
  if (cached && now < cached.expiresAt) {
    return cached.snapshot;
  }
  if (!inFlight) {
    inFlight = fetchSnapshot()
      .then((snapshot) => {
        cached = { snapshot, expiresAt: Date.now() + MEMO_TTL_MS };
        return snapshot;
      })
      .finally(() => {
        inFlight = null;
      });
  }
  return inFlight;
}

export function resetMockPricesCache(): void {
  cached = null;
  inFlight = null;
}

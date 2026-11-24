import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@/")) {
      return nextResolve(new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url).href, context);
    }
    return nextResolve(specifier, context);
  }
});

const { computePosition, formatSignedPercent, formatSignedUnits } =
  await import("../src/features/invest/lib/position.ts");
const { PortfolioSchema } = await import("../src/features/invest/schemas/portfolio.schema.ts");

test("computePosition computes value, avg entry NAV, PnL and ownership for real testnet wallet", () => {
  const pos = computePosition({
    shares: 43_879n,
    nav: {
      total_value: 71_210_003n,
      total_supply: 43_879n,
      nav_per_share: 16_228_350_957n
    },
    summary: {
      sharesFromEvents: 43_879n,
      totalDepositedUsdc: 80_000_000n,
      totalRedeemedUsdc: 8_839_308n,
      costBasisUsdc: 18_999_763n,
      realizedPnlUsdc: -102n,
      basisIncomplete: false
    }
  });

  assert.equal(pos.currentValueUsdc, 71_208_381n);
  assert.equal(pos.ownershipBps, 10_000);
  assert.equal(pos.costBasisUsdc, 18_999_763n);
  assert.equal(pos.avgEntryNav, 4_330_035_552n);
  assert.equal(pos.unrealizedPnlUsdc, 52_208_618n);
  assert.equal(pos.unrealizedPnlBps, 27_478);
  assert.equal(pos.navChangeBps, 27_478);
  assert.equal(pos.realizedPnlUsdc, -102n);
  assert.equal(pos.sharesMismatch, false);
  assert.equal(pos.basisIncomplete, false);
});

test("computePosition handles missing summary (fallback to live shares and value only)", () => {
  const pos = computePosition({
    shares: 10_000n,
    nav: {
      total_value: 50_000_000n,
      total_supply: 20_000n,
      nav_per_share: 25_000_000_000n
    },
    summary: null
  });

  assert.equal(pos.currentValueUsdc, 24_998_750n);
  assert.equal(pos.ownershipBps, 5_000);
  assert.equal(pos.costBasisUsdc, null);
  assert.equal(pos.unrealizedPnlUsdc, null);
  assert.equal(pos.sharesMismatch, false);
});

test("computePosition flags sharesMismatch when on-chain balance differs from event balance", () => {
  const pos = computePosition({
    shares: 50_000n,
    nav: {
      total_value: 100_000_000n,
      total_supply: 50_000n,
      nav_per_share: 20_000_000_000n
    },
    summary: {
      sharesFromEvents: 40_000n,
      totalDepositedUsdc: 40_000_000n,
      totalRedeemedUsdc: 0n,
      costBasisUsdc: 40_000_000n,
      realizedPnlUsdc: 0n,
      basisIncomplete: false
    }
  });

  assert.equal(pos.sharesMismatch, true);
  assert.equal(pos.avgEntryNav, 10_000_000_000n);
});

test("computePosition handles zero balance cleanly", () => {
  const pos = computePosition({
    shares: 0n,
    nav: {
      total_value: 10_000_000n,
      total_supply: 10_000n,
      nav_per_share: 10_000_000_000n
    },
    summary: {
      sharesFromEvents: 0n,
      totalDepositedUsdc: 10_000_000n,
      totalRedeemedUsdc: 11_000_000n,
      costBasisUsdc: 0n,
      realizedPnlUsdc: 1_000_000n,
      basisIncomplete: false
    }
  });

  assert.equal(pos.currentValueUsdc, 0n);
  assert.equal(pos.ownershipBps, 0);
  assert.equal(pos.avgEntryNav, null);
  assert.equal(pos.unrealizedPnlUsdc, 0n);
  assert.equal(pos.unrealizedPnlBps, null);
  assert.equal(pos.realizedPnlUsdc, 1_000_000n);
});

test("signed formatters render positive, negative and zero values", () => {
  assert.equal(formatSignedUnits(52_208_618n), "+5.2208618");
  assert.equal(formatSignedUnits(-102n), "-0.0000102");
  assert.equal(formatSignedUnits(0n), "0");
  assert.equal(formatSignedPercent(27_478), "+274.78%");
  assert.equal(formatSignedPercent(-125), "-1.25%");
  assert.equal(formatSignedPercent(0), "0.00%");
});

test("PortfolioSchema coerces decimal strings including negative realizedPnlUsdc to bigint", () => {
  const parsed = PortfolioSchema.parse({
    address: "GCZH5LHQCFV37ROQW7ASWFCPR3DUSTLVNSHSNUX7H7CLESFKOKZWCENN",
    vault: "CDFBRYZCIFR6AHKKOACI6VWMULCBPEIMC6UAK6KJMQSV5N7AP5VEVXIW",
    sharesFromEvents: "43879",
    totalDepositedUsdc: "80000000",
    totalRedeemedUsdc: "8839308",
    costBasisUsdc: "18999763",
    realizedPnlUsdc: "-102",
    inKindShares: "126814",
    inKindPayouts: [
      { token: "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA", amount: "4571297" }
    ],
    basisIncomplete: false,
    firstDepositLedger: "5552006",
    lastEventLedger: "5851311",
    indexing: {
      enabled: false,
      indexedThroughLedger: "5875080"
    },
    events: []
  });

  assert.equal(parsed.sharesFromEvents, 43_879n);
  assert.equal(parsed.realizedPnlUsdc, -102n);
  assert.equal(parsed.indexing.indexedThroughLedger, 5_875_080n);
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { afterEach, mock, test } from "node:test";

import { Asset, Keypair, nativeToScVal, rpc } from "@stellar/stellar-sdk";
import axios from "axios";

// Node 24's built-in TypeScript stripping; no test framework or network required.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@/")) {
      return nextResolve(new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url).href, context);
    }
    return nextResolve(specifier, context);
  }
});
process.env.NEXT_PUBLIC_SITE_URL = "http://localhost:3001";
process.env.NEXT_PUBLIC_API_URL = "http://localhost:3000";
process.env.NEXT_PUBLIC_STELLAR_NETWORK = "TESTNET";
process.env.NEXT_PUBLIC_STELLAR_RPC_URL = "https://soroban-testnet.stellar.org";

const { contractsConfig: config } = await import("../src/config/contracts.config.ts");
const { encodeLazerPayload, mockPrices } =
  await import("../src/features/vault/lib/lazer-payload.ts");
const { formatUnits, formatPrice } = await import("../src/lib/format-units.ts");
const { vaultErrorMessage } = await import("../src/features/vault/lib/vault-errors.ts");
const { simulateRead } = await import("../src/features/vault/api/soroban-read.api.ts");
const { getMockPrices, resetMockPricesCache } =
  await import("../src/features/vault/api/get-mock-prices.api.ts");
const { getVaultConfig } = await import("../src/features/vault/api/get-vault-config.api.ts");
const { getShareBalance } = await import("../src/features/vault/api/get-share-balance.api.ts");
const { getVaultNav } = await import("../src/features/vault/api/get-vault-nav.api.ts");
const { NavSchema } = await import("../src/features/vault/schemas/vault.schema.ts");
const json = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));

const yahooOracleResponse = {
  source: "yahoo",
  fetchedAt: "2026-11-24T20:05:00.000Z",
  feeds: [
    {
      code: "AAPL",
      feedId: 922,
      price: "34908000",
      exponent: -5,
      quotedAt: "2026-11-24T20:00:01.000Z",
      stale: false
    },
    {
      code: "NVDA",
      feedId: 1314,
      price: "16505000",
      exponent: -5,
      quotedAt: "2026-11-24T20:00:01.000Z",
      stale: false
    },
    {
      code: "TSLA",
      feedId: 1435,
      price: "38546000",
      exponent: -5,
      quotedAt: "2026-11-24T20:00:00.000Z",
      stale: false
    },
    {
      code: "SPY",
      feedId: 1398,
      price: "72229000",
      exponent: -5,
      quotedAt: "2026-11-24T20:00:00.000Z",
      stale: false
    }
  ]
};

const liveConfig = {
  admin: config.sourceAccount,
  oracle: config.oracle,
  usdc: config.usdc,
  paused: false,
  max_price_age_secs: 300n
};
const basket = config.feeds.map((feed) => ({
  token: feed.token,
  feed_id: feed.feedId,
  weight_bps: feed.weightBps,
  decimals: 7
}));
const nav = {
  holdings: [],
  usdc_balance: 401n,
  total_value: 401n,
  total_supply: 0n,
  nav_per_share: 4020000000n,
  price_timestamp_us: 1800000000000000n
};
const success = (value) => ({
  transactionData: {},
  latestLedger: 123,
  result: {
    retval: nativeToScVal(
      value,
      Array.isArray(value)
        ? {
            type: {
              token: ["symbol", "address"],
              feed_id: ["symbol", "u32"],
              weight_bps: ["symbol", "u32"],
              decimals: ["symbol", "u32"]
            }
          }
        : undefined
    ),
    auth: []
  }
});
function stubReads(values = {}) {
  resetMockPricesCache();
  mock.method(axios.Axios.prototype, "request", async () => ({ data: yahooOracleResponse }));
  mock.method(rpc.Server.prototype, "getNetwork", async () => ({
    passphrase: config.networkPassphrase
  }));
  mock.method(rpc.Server.prototype, "sendTransaction", () => assert.fail("Read must never submit"));
  return mock.method(rpc.Server.prototype, "simulateTransaction", async (tx) => {
    assert.equal(tx.signatures.length, 0);
    assert.equal(tx.source, config.sourceAccount);
    assert.equal(tx.operations.length, 1);
    const invocation = tx.operations[0].func.invokeContract;
    const method = new TextDecoder().decode(invocation.functionName.bytes);
    if (values[method] instanceof Error) throw values[method];
    return success(
      values[method] ?? { config: liveConfig, constituents: basket, nav, balance: 0n }[method]
    );
  });
}
afterEach(() => mock.restoreAll());

test("browser encoder matches the independent signed-value golden vector", () => {
  const bytes = encodeLazerPayload(1n, [
    { feedId: 922, price: -2n, exponent: -5, timestampUs: 1n }
  ]);
  assert.equal(
    Buffer.from(bytes).toString("hex"),
    "e4bd474d" +
      "00".repeat(65) +
      "2900" +
      "75d3c79301000000000000000301" +
      "9a0300000300feffffffffffffff04fbff0c010100000000000000"
  );
});

test("payload preserves all four feeds, timestamps, signed boundaries and zero signatures", () => {
  const time = (1n << 64n) - 1n;
  const bytes = encodeLazerPayload(time, mockPrices(time, config.feeds));
  const view = new DataView(bytes.buffer);
  assert.equal(bytes.length, 193);
  assert.equal(view.getBigUint64(75, true), time);
  assert.ok(bytes.slice(4, 69).every((byte) => byte === 0));
  config.feeds.forEach((feed, i) => {
    assert.equal(view.getUint32(85 + i * 27, true), feed.feedId);
    assert.equal(view.getBigInt64(91 + i * 27, true), 10000000n);
    assert.equal(view.getInt16(100 + i * 27, true), -5);
  });
  assert.equal(encodeLazerPayload(0n, []).length, 85);
  assert.doesNotThrow(() =>
    encodeLazerPayload(time, [
      { feedId: 0xffffffff, price: -(1n << 63n), exponent: -32768, timestampUs: time },
      { feedId: 0, price: (1n << 63n) - 1n, exponent: 32767, timestampUs: 0n }
    ])
  );
});

test("payload rejects out-of-range fields instead of silently truncating", () => {
  for (const patch of [
    { feedId: -1 },
    { feedId: 2 ** 32 },
    { feedId: 1.5 },
    { exponent: NaN },
    { exponent: 32768 },
    { exponent: -32769 },
    { price: 1n << 63n },
    { price: -(1n << 63n) - 1n },
    { timestampUs: -1n },
    { timestampUs: 1n << 64n }
  ]) {
    assert.throws(
      () => encodeLazerPayload(0n, [{ ...mockPrices(0n, config.feeds)[0], ...patch }]),
      RangeError
    );
  }
  assert.throws(() => encodeLazerPayload(-1n, []), RangeError);
  assert.throws(() => encodeLazerPayload(1n << 64n, []), RangeError);
  assert.throws(
    () => encodeLazerPayload(0n, Array(256).fill(mockPrices(0n, config.feeds)[0])),
    RangeError
  );
});

test("amounts retain tiny residuals and full i128 precision", () => {
  assert.equal(formatUnits(1n), "0.0000001");
  assert.equal(formatUnits(0n), "0");
  assert.equal(formatUnits(-10000001n), "-1.0000001");
  assert.equal(formatUnits((1n << 127n) - 1n), "17014118346046923173168730371588.4105727");
  assert.equal(formatUnits(4020000000n), "402");
  assert.equal(formatPrice(10000000n, -5), "100");
  assert.equal(formatPrice(123n, 2), "12300");
  assert.equal(formatPrice(1n, -18), "0.000000000000000001");
  assert.throws(() => formatUnits(1n, 19), RangeError);
  assert.throws(() => formatPrice(1n, 1.5), RangeError);
});

test("public config agrees with committed deployment manifest", () => {
  const manifest = json("../../contracts/deployments/testnet.json");
  assert.equal(config.vault, manifest.contracts.vault);
  assert.equal(config.oracle, manifest.contracts.oracle);
  assert.equal(config.usdc, manifest.contracts.usdc);
  assert.equal(config.sourceAccount, manifest.issuer);
  assert.deepEqual(config.feeds, manifest.feeds);
  assert.equal(manifest.version, config.manifestVersion);
  assert.equal(config.mockSodax, manifest.contracts.mockSodax);
  assert.equal(config.keeper, manifest.keeper);
  assert.equal(config.executionStartLedger, manifest.executionStartLedger);
  assert.equal(config.stockIssuer, manifest.issuer);
  assert.equal(config.usdcIssuer, manifest.usdcIssuer);
});

test("classic asset codes and issuers derive the configured SAC contract ids", () => {
  assert.equal(
    new Asset(config.usdcCode, config.usdcIssuer).contractId(config.networkPassphrase),
    config.usdc
  );
  for (const feed of config.feeds) {
    assert.equal(
      new Asset(feed.code, config.stockIssuer).contractId(config.networkPassphrase),
      feed.token
    );
  }
});

test("config and NAV are unsigned simulated reads; balances preserve zero and large values", async () => {
  const simulate = stubReads({ balance: (1n << 127n) - 1n });
  assert.deepEqual((await getVaultConfig()).constituents, basket);
  assert.equal((await getVaultNav()).nav.nav_per_share, 4020000000n);
  assert.equal((await getShareBalance(config.sourceAccount)).balance, (1n << 127n) - 1n);
  assert.ok(simulate.mock.callCount() > 0);
});

test("wrong RPC network fails before any simulation", async () => {
  const simulate = stubReads();
  rpc.Server.prototype.getNetwork.mock.mockImplementation(async () => ({
    passphrase: "Public Global Stellar Network ; September 2015"
  }));
  await assert.rejects(() => simulateRead(config.vault, "config"), /network mismatch/i);
  assert.equal(simulate.mock.callCount(), 0);
});

test("changed oracle or basket prevents mock NAV from being used", async () => {
  const simulate = stubReads({ config: { ...liveConfig, oracle: config.usdc } });
  await assert.rejects(getVaultNav, /differs from the expected deployment/);
  assert.equal(simulate.mock.callCount(), 2);
  simulate.mock.mockImplementation(async (tx) =>
    success(
      new TextDecoder().decode(tx.operations[0].func.invokeContract.functionName.bytes) === "config"
        ? liveConfig
        : []
    )
  );
  await assert.rejects(getVaultConfig);
});

test("RPC errors, absent values and restoration requests never return fake NAV", async () => {
  const simulate = stubReads();
  for (const [response, expected] of [
    [{ error: "Error(Contract, #7)" }, /stale/],
    [{ error: "Error(Storage, MissingValue)" }, /unavailable or archived/],
    [{ transactionData: {}, latestLedger: 123 }, /no data returned/i],
    [{ ...success(0n), restorePreamble: { transactionData: {} } }, /restoration/]
  ]) {
    simulate.mock.mockImplementation(async () => response);
    await assert.rejects(() => simulateRead(config.vault, "nav"), expected);
  }
});

test("responses reject lossy numbers and invalid values", () => {
  assert.equal(NavSchema.parse(nav).total_supply, 0n);
  assert.throws(() => NavSchema.parse({ ...nav, total_value: Number.MAX_SAFE_INTEGER + 1 }));
  assert.throws(() => NavSchema.parse({ ...nav, total_supply: -1n }));
  assert.match(vaultErrorMessage(new Error("Error(Contract, #9)")), /older/);
});

test("mock prices fetch from backend oracle endpoint, memoize briefly, and fall back to $100 on error", async () => {
  resetMockPricesCache();
  const reqMock = mock.method(axios.Axios.prototype, "request", async () => ({
    data: yahooOracleResponse
  }));
  const first = await getMockPrices();
  const second = await getMockPrices();
  assert.equal(reqMock.mock.callCount(), 1);
  assert.equal(first, second);
  assert.equal(first.source, "yahoo");
  assert.equal(first.feeds[0].price, 34_908_000n);
  assert.equal(first.feeds[3].price, 72_229_000n);

  mock.restoreAll();
  stubReads();
  const navResult = await getVaultNav();
  assert.equal(navResult.priceSource, "yahoo");
  assert.equal(navResult.priceStale, false);

  resetMockPricesCache();
  mock.restoreAll();
  mock.method(axios.Axios.prototype, "request", async () => {
    throw new Error("backend unreachable");
  });
  const fallback = await getMockPrices();
  assert.equal(fallback.source, "fallback");
  assert.equal(fallback.feeds.length, config.feeds.length);
  assert.ok(fallback.feeds.every((feed) => feed.price === 10_000_000n && feed.stale === true));
});

test("vault activity accepts account (G…) and contract (C…) investors only", async () => {
  const { VaultActivityItemSchema } =
    await import("../src/features/vault/schemas/vault-activity.schema.ts");
  const row = (investor) => ({
    eventId: "e1",
    type: 1,
    typeLabel: "DEPOSIT",
    investor,
    shares: "10",
    usdcAmount: "10",
    txHash: null,
    ledger: "1",
    createdAt: "2026-11-24T00:00:00.000Z"
  });
  assert.ok(VaultActivityItemSchema.safeParse(row(Keypair.random().publicKey())).success);
  assert.ok(VaultActivityItemSchema.safeParse(row(config.vault)).success);
  assert.equal(VaultActivityItemSchema.safeParse(row("not-an-address")).success, false);
  assert.equal(VaultActivityItemSchema.safeParse(row(config.vault.slice(1))).success, false);
});

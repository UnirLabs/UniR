import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { afterEach, beforeEach, mock, test } from "node:test";

import {
  Account,
  Address,
  Keypair,
  nativeToScVal,
  rpc,
  scValToNative,
  SorobanDataBuilder,
  TransactionBuilder
} from "@stellar/stellar-sdk";
import axios from "axios";

const fakeWallet = new URL("./fixtures/fake-wallet.mjs", import.meta.url).href;
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@/lib/stellar-wallet") return nextResolve(fakeWallet, context);
    if (specifier.startsWith("@/")) {
      return nextResolve(new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url).href, context);
    }
    return nextResolve(specifier, context);
  }
});
process.env.NEXT_PUBLIC_SITE_URL = "http://localhost:3003";
process.env.NEXT_PUBLIC_API_URL = "http://localhost:3002";
process.env.NEXT_PUBLIC_STELLAR_NETWORK = "TESTNET";
process.env.NEXT_PUBLIC_STELLAR_RPC_URL = "https://soroban-testnet.stellar.org";

const { wallet } = await import(fakeWallet);
const { contractsConfig: config } = await import("../src/config/contracts.config.ts");
const { resetMockPricesCache } = await import("../src/features/vault/api/get-mock-prices.api.ts");
const amounts = await import("../src/features/invest/lib/amounts.ts");
const vaultTx = await import("../src/features/invest/lib/vault-tx.ts");
const { txErrorMessage } = await import("../src/features/invest/lib/tx-errors.ts");
const { summarizeKeeper, isTerminal } =
  await import("../src/features/invest/lib/keeper-tracking.ts");
const { KeeperIntentsResponseSchema, KeeperStatusSchema } =
  await import("../src/features/invest/schemas/keeper.schema.ts");
const { executeVaultCall, quoteVaultCall } =
  await import("../src/features/invest/api/soroban-tx.api.ts");
const json = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));

const investor = Keypair.random();
const address = investor.publicKey();
const nav = { total_value: 4_000_000_000n, total_supply: 10_000_000n };

const sampleOracleResponse = {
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

beforeEach(() => {
  wallet.signer = investor;
  wallet.passphrase = config.networkPassphrase;
  wallet.calls = [];
  wallet.override = null;
  resetMockPricesCache();
  mock.method(axios.Axios.prototype, "request", async () => ({ data: sampleOracleResponse }));
});
afterEach(() => mock.restoreAll());

test("amount parser is exact, bounded and never uses floating point", () => {
  assert.equal(amounts.parseAmount("2"), 20_000_000n);
  assert.equal(amounts.parseAmount("0.0000001"), 1n);
  assert.equal(amounts.parseAmount(".5"), 5_000_000n);
  assert.equal(amounts.parseAmount("1."), 10_000_000n);
  assert.equal(amounts.parseAmount(" 12345678901234.1234567 "), 123456789012341234567n);
  for (const bad of ["", ".", "-1", "1e3", "0", "0.00000001", "1,5", "abc", "1.2.3"]) {
    assert.throws(() => amounts.parseAmount(bad), RangeError, bad);
    assert.equal(amounts.tryParseAmount(bad), null);
  }
  assert.throws(() => amounts.parseAmount("1".repeat(40)), /too large/);
});

test("quote math mirrors the vault's virtual-share formulas and slippage floor", () => {
  assert.equal(amounts.applySlippage(10_000n), 9_950n);
  assert.equal(amounts.applySlippage(10_000n, 0), 10_000n);
  assert.equal(amounts.applySlippage(1n), 0n);
  assert.throws(() => amounts.applySlippage(1n, 10_001), RangeError);
  // shares = usdc(S+1)/(T+1); usdc = shares(T+1)/(S+1)
  assert.equal(
    amounts.previewShares(20_000_000n, nav),
    (20_000_000n * 10_000_001n) / 4_000_000_001n
  );
  assert.equal(amounts.previewUsdc(1_000_000n, nav), (1_000_000n * 4_000_000_001n) / 10_000_001n);
  assert.equal(
    amounts.previewShares(20_000_000n, { total_value: 401n, total_supply: 0n }),
    49_751n
  );
});

test("max shares redeemable via USDC is the exact idle-liquidity boundary", () => {
  for (const idle of [1n, 7n, 400_000_000n, 123_456_789n]) {
    const max = amounts.maxSharesForUsdc(idle, nav, 10n ** 12n);
    assert.ok(amounts.previewUsdc(max, nav) <= idle);
    assert.ok(amounts.previewUsdc(max + 1n, nav) > idle);
  }
  assert.equal(amounts.maxSharesForUsdc(10n ** 12n, nav, 5n), 5n);
  assert.equal(amounts.maxSharesForUsdc(0n, nav, 5n), 0n);
  assert.equal(amounts.weightBps(1n, 4n), 2500);
  assert.equal(amounts.weightBps(1n, 0n), 0);
  assert.equal(amounts.formatBps(2500), "25.00%");
});

test("fee cap refuses prepared fees above 2 XLM", () => {
  assert.equal(vaultTx.assertFeeCap("20000000"), 20_000_000n);
  assert.throws(() => vaultTx.assertFeeCap("20000001"), /exceeds the 2 XLM safety cap/);
  assert.throws(() => vaultTx.assertFeeCap(5n, 4n), /Nothing was signed/);
  // Consent raises the limit to 10 XLM, never beyond.
  assert.equal(vaultTx.assertFeeCap("34224993", vaultTx.HARD_FEE_LIMIT_STROOPS), 34_224_993n);
  assert.throws(() => vaultTx.assertFeeCap("100000001", 10n ** 12n), /10 XLM safety cap/);
});

test("fees between 2 and 10 XLM are signed only with an explicit fee limit", async () => {
  let chain = stubChain({ fee: 34_224_993 });
  await assert.rejects(
    executeVaultCall(address, "deposit", () => vaultTx.depositArgs(address, 1n, 0n)),
    /2 XLM safety cap/
  );
  assert.equal(wallet.calls.length, 0);
  mock.restoreAll();
  chain = stubChain({ fee: 34_224_993 });
  const result = await executeVaultCall(
    address,
    "deposit",
    () => vaultTx.depositArgs(address, 1n, 0n),
    { feeLimit: vaultTx.HARD_FEE_LIMIT_STROOPS }
  );
  assert.equal(result.status, "SUCCESS");
  assert.equal(chain.sent[0].fee, "34224993");
});

test("deposit/redeem arguments encode address, i128 amounts and live backend oracle prices", async () => {
  const args = await vaultTx.depositArgs(address, 20_000_000n, 19_900_000n);
  assert.equal(args.length, 4);
  assert.equal(scValToNative(args[0]), address);
  assert.equal(scValToNative(args[1]), 20_000_000n);
  assert.equal(scValToNative(args[2]), 19_900_000n);
  const payload = scValToNative(args[3]);
  assert.equal(payload.length, 193);
  const view = new DataView(payload.buffer, payload.byteOffset);
  const ts = view.getBigUint64(75, true);
  assert.ok(Math.abs(Number(ts / 1000n) - Date.now()) < 10_000);
  // First feed (AAPL) carries the backend Yahoo quote ($349.08 at exponent -5).
  assert.equal(view.getUint32(85, true), 922);
  assert.equal(view.getBigInt64(91, true), 34_908_000n);
  const big = (1n << 100n) + 3n;
  assert.equal(scValToNative((await vaultTx.redeemArgs(address, big, 0n))[1]), big);
  assert.deepEqual(vaultTx.redeemInKindArgs(address, 7n).map(scValToNative), [address, 7n]);
});

test("return values decode as bigint; payload tuples validate", () => {
  assert.equal(
    vaultTx.decodeAmount(nativeToScVal((1n << 120n) + 1n, { type: "i128" })),
    (1n << 120n) + 1n
  );
  assert.throws(() => vaultTx.decodeAmount(undefined), /returned no value/);
  const payouts = nativeToScVal(
    [[new Address(config.usdc), nativeToScVal(5n, { type: "i128" })]].map(([a, v]) =>
      nativeToScVal([a.toScVal(), v])
    )
  );
  assert.deepEqual(vaultTx.decodePayouts(payouts), [[config.usdc, 5n]]);
  assert.equal(vaultTx.transactionResultCode(undefined), "unknown");
  assert.equal(vaultTx.toHex(new Uint8Array([0, 15, 255])), "000fff");
});

test("wallet, network and contract errors map to bounded investor messages", () => {
  const cases = [
    [{ code: -4, message: "User declined access" }, /cancelled/],
    [{ code: -1, message: "The user closed the modal." }, /cancelled/],
    [new Error("The user rejected this request."), /cancelled/],
    [new Error("Error(Contract, #12)"), /insufficient idle USDC/],
    [new Error("Error(Contract, #18)"), /reserve/],
    [new Error("Error(Contract, #16)"), /already executed/],
    [new Error("txBAD_SEQ"), /sequence/],
    [new Error("txINSUFFICIENT_BALANCE"), /XLM/],
    [new Error("Account not found: G..."), /Friendbot/],
    [new Error("Your wallet is on a different network."), /Testnet/],
    [new Error("x".repeat(400)), /Couldn't read vault data/]
  ];
  for (const [error, expected] of cases) assert.match(txErrorMessage(error), expected);
});

test("keeper schemas accept the committed week-2 API evidence and reject lossy numbers", () => {
  const evidence = json("../../contracts/deployments/sow-1/testnet-week2-keeper-api.json");
  const status = KeeperStatusSchema.parse(evidence.status);
  assert.equal(status.cursor.lastLedger, 5552857n);
  const intent = evidence.status.latestIntent;
  const page = KeeperIntentsResponseSchema.parse({ data: [intent], pagination: {} });
  assert.equal(page.data[0].amountOut, 803100n);
  assert.throws(() => KeeperIntentsResponseSchema.parse({ data: [{ ...intent, amountIn: 8031 }] }));
});

test("keeper tracking reduces to indexing, none, executing, complete and attention", () => {
  const txHash = "a".repeat(64);
  const status = (lastLedger, latest) => ({
    enabled: true,
    ready: true,
    readiness: "READY",
    workerLiveness: "UNKNOWN",
    cursor: { lastLedger, updatedAt: "" },
    latestEvent: latest
  });
  const leg = (s) => ({ status: s });
  const base = { kind: "deposit", txHash, txLedger: 100 };
  assert.equal(summarizeKeeper({ ...base, error: true }).phase, "unavailable");
  assert.equal(
    summarizeKeeper({ ...base, status: { ...status(1n), enabled: false } }).phase,
    "unavailable"
  );
  assert.equal(summarizeKeeper({ ...base, intents: [], status: status(99n) }).phase, "indexing");
  assert.equal(
    summarizeKeeper({
      ...base,
      intents: [],
      status: status(100n, { txHash, ledger: 100n, processed: false })
    }).phase,
    "indexing"
  );
  const none = summarizeKeeper({
    ...base,
    intents: [],
    status: status(100n, { txHash, ledger: 100n, processed: true })
  });
  assert.equal(none.phase, "none");
  assert.ok(isTerminal(none));
  const executing = summarizeKeeper({ ...base, intents: [leg(3), leg(2), leg(1), leg(6)] });
  assert.deepEqual([executing.phase, executing.done, executing.total], ["executing", 2, 4]);
  assert.ok(!isTerminal(executing));
  assert.equal(summarizeKeeper({ ...base, intents: [leg(3), leg(6)] }).phase, "complete");
  assert.equal(summarizeKeeper({ ...base, intents: [leg(3), leg(5)] }).phase, "attention");
  assert.match(
    summarizeKeeper({
      ...base,
      kind: "redeem",
      intents: [],
      status: status(200n, { txHash: "b".repeat(64), ledger: 150n, processed: true })
    }).message,
    /reserve is still healthy/
  );
});

function stubChain({ fee = 50_000, restore = false, send = "PENDING", poll = "SUCCESS" } = {}) {
  const order = [];
  let sequence = 100n;
  const retval = nativeToScVal(49_875n, { type: "i128" });
  mock.method(axios.Axios.prototype, "request", async () => ({ data: sampleOracleResponse }));
  mock.method(rpc.Server.prototype, "getNetwork", async () => ({
    passphrase: config.networkPassphrase
  }));
  mock.method(rpc.Server.prototype, "getAccount", async (id) => new Account(id, String(sequence)));
  const simulate = mock.method(rpc.Server.prototype, "simulateTransaction", async (tx) => {
    order.push("simulate");
    assert.equal(tx.signatures.length, 0);
    const response = {
      latestLedger: 123,
      minResourceFee: "40000",
      transactionData: new SorobanDataBuilder(),
      result: { retval, auth: [] }
    };
    return restore && simulate.mock.callCount() === 0
      ? {
          ...response,
          restorePreamble: { minResourceFee: "1000", transactionData: new SorobanDataBuilder() }
        }
      : response;
  });
  const prepare = mock.method(rpc.Server.prototype, "prepareTransaction", async (tx) => {
    order.push("prepare");
    return TransactionBuilder.cloneFrom(tx, { fee: String(fee) }).build();
  });
  const sent = [];
  mock.method(rpc.Server.prototype, "sendTransaction", async (tx) => {
    order.push("send");
    sent.push(tx);
    sequence += 1n;
    if (send instanceof Error) throw send;
    return { status: send, hash: Buffer.from(tx.hash()).toString("hex") };
  });
  mock.method(rpc.Server.prototype, "pollTransaction", async () => {
    order.push("poll");
    return poll === "SUCCESS"
      ? { status: "SUCCESS", ledger: 456, returnValue: retval }
      : { status: poll };
  });
  return { order, sent, prepare, simulate };
}

test("deposit pipeline: simulate → prepare → sign → record hash → send → poll → decode", async () => {
  const chain = stubChain();
  const events = [];
  const result = await executeVaultCall(
    address,
    "deposit",
    () => vaultTx.depositArgs(address, 20_000_000n, 49_000n),
    {
      onStage: (stage) => events.push(stage),
      onSubmitted: (hash, purpose) => events.push(`recorded:${purpose}:${hash.length}`)
    }
  );
  assert.equal(result.status, "SUCCESS");
  assert.equal(result.ledger, 456);
  assert.equal(vaultTx.decodeAmount(result.returnValue), 49_875n);
  assert.deepEqual(chain.order, ["simulate", "prepare", "send", "poll"]);
  assert.deepEqual(events, [
    "preparing",
    "signing",
    "recorded:main:64",
    "submitting",
    "confirming"
  ]);
  assert.equal(chain.sent.length, 1);
  const tx = chain.sent[0];
  assert.equal(tx.source, address);
  assert.ok(investor.verify(tx.hash(), tx.signatures[0].signature));
  assert.equal(result.hash, Buffer.from(tx.hash()).toString("hex"));
  const call = tx.operations[0].func.value;
  assert.equal(scValToNative(call.args[1]), 20_000_000n);
  assert.equal(wallet.calls[0].passphrase, config.networkPassphrase);
});

test("fee cap, tampered wallet output and wrong wallet network stop before send", async () => {
  let chain = stubChain({ fee: 20_000_001 });
  await assert.rejects(
    executeVaultCall(address, "deposit", () => vaultTx.depositArgs(address, 1n, 0n)),
    /safety cap/
  );
  assert.equal(wallet.calls.length, 0);
  assert.ok(!chain.order.includes("send"));
  mock.restoreAll();

  chain = stubChain();
  wallet.override = (xdr, passphrase) => {
    const tx = TransactionBuilder.fromXDR(xdr, passphrase);
    const changed = TransactionBuilder.cloneFrom(tx, { fee: "99999" }).build();
    changed.sign(investor);
    return changed.toXDR();
  };
  await assert.rejects(
    executeVaultCall(address, "deposit", () => vaultTx.depositArgs(address, 1n, 0n)),
    /different or unsigned/
  );
  assert.ok(!chain.order.includes("send"));
  mock.restoreAll();

  chain = stubChain();
  wallet.passphrase = "Public Global Stellar Network ; September 2015";
  await assert.rejects(
    executeVaultCall(address, "deposit", () => vaultTx.depositArgs(address, 1n, 0n)),
    /different network/
  );
  assert.deepEqual(chain.order, []);
});

test("network rejection and unknown send outcomes are reported, never resent", async () => {
  let chain = stubChain({ send: "ERROR" });
  const rejected = await executeVaultCall(address, "redeem", () =>
    vaultTx.redeemArgs(address, 1n, 0n)
  );
  assert.equal(rejected.status, "REJECTED");
  assert.deepEqual(chain.order, ["simulate", "prepare", "send"]);
  mock.restoreAll();

  chain = stubChain({ send: new Error("socket hang up"), poll: "NOT_FOUND" });
  const recorded = [];
  const unknown = await executeVaultCall(
    address,
    "redeem",
    () => vaultTx.redeemArgs(address, 1n, 0n),
    { onSubmitted: (hash) => recorded.push(hash) }
  );
  assert.equal(unknown.status, "PENDING");
  assert.deepEqual(recorded, [unknown.hash]);
  assert.equal(chain.sent.length, 1);
  assert.deepEqual(chain.order, ["simulate", "prepare", "send", "poll"]);
});

test("archived state is restored by a separately signed transaction first", async () => {
  const chain = stubChain({ restore: true });
  const purposes = [];
  const result = await executeVaultCall(
    address,
    "deposit",
    () => vaultTx.depositArgs(address, 1n, 0n),
    { onSubmitted: (_hash, purpose) => purposes.push(purpose) }
  );
  assert.equal(result.status, "SUCCESS");
  assert.deepEqual(purposes, ["restore", "main"]);
  assert.equal(chain.sent.length, 2);
  assert.equal(chain.sent[0].operations[0].type, "restoreFootprint");
  assert.equal(chain.sent[1].operations[0].type, "invokeHostFunction");
});

test("quotes are unsigned simulations that surface restore requirements and fees", async () => {
  const chain = stubChain({ restore: true });
  const quote = await quoteVaultCall(
    address,
    "deposit",
    await vaultTx.depositArgs(address, 1n, 0n)
  );
  assert.equal(quote.value, 49_875n);
  assert.equal(quote.restoreRequired, true);
  assert.equal(quote.estimatedFee, 100n + 40_000n + 1_000n);
  assert.deepEqual(chain.order, ["simulate"]);
  assert.equal(wallet.calls.length, 0);
});

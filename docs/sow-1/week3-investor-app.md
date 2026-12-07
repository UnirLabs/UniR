# Week 3 — Next.js 1-click investor application

> **Archived — SOW 1 (26 Oct–24 Nov 2026), closed 2026-12-03.** Frozen record; only relative links were updated. Package index: [SOW 1 handover](README.md). Current operations: [runbook](../runbook.md).

> **TESTNET MOCK ONLY.** Unsigned Mock Pyth, fixed $100 prices, issuer-controlled stocks and atomic Mock SODAX fills. Do not use real funds.

## What was built

- **`/invest`** (public, `frontend/src/features/invest`) — wallet connection, live NAV, basket breakdown, deposit modal, redemption, Keeper swap tracking and recent activity. `/vault` stays read-only.
- **Wallet:** Stellar Wallets Kit with **Varial (formerly Freighter)** first, plus Albedo, xBull, LOBSTR, Rabet and Hana. The investor connects directly; no NestJS/SEP-10 session is needed to transact. The wallet's reported network must be Testnet.
- **Soroban RPC pipeline** (`api/soroban-tx.api.ts`): simulate → optional `RestoreFootprint` (separately signed) → `prepareTransaction` → fee check → wallet signature → hash recorded **before** send → `sendTransaction` → `pollTransaction` → decode the contract return value. Every simulation uses a freshly built mock price payload. A wallet that returns a different or unsigned transaction is rejected. Unknown outcomes are polled and shown as pending, **never resent**.
- **Fee policy:** a prepared fee of up to **2 XLM** is signed normally. From **2 to 10 XLM**, the investor must tick a confirmation in the modal (storage rent after inactivity can cost more). Fees above 10 XLM are always refused before signing.
- **Deposit modal:** an exact 7-decimal parser, simulated quote, `min_shares` = quote − 0.5%, and NAV/share and fee estimates. The confirmation shows the **minted uIDX from the on-chain return value**, the explorer link and a live Keeper tracker.
- **Redemption:** USDC redeem with _Max_ and _Max via USDC_ (exact idle-liquidity boundary); `min_usdc` = quote − 0.5%. If the amount exceeds idle USDC, the panel offers an explicit **in-kind** fallback with a payout preview and a one-transaction "add missing stock trustlines" step.
- **Live NAV:** recomputed every 15 s (unsigned simulation), with the ledger and the time since the last update. The basket table shows actual custody weights against targets (USDC reserve from `execution_config()`, stocks share the remainder).
- **Keeper tracking:** polls `GET /v1/keeper/intents?triggerTx=<investor tx>` and `/v1/keeper/status` every 5 s until a terminal state. Possible states: indexing, _no swaps needed_, executing (n/m legs), complete, or attention (FAILED/EXPIRED leg). If the backend is down, the tracker degrades to "unavailable", and the investor's transaction is unaffected.
- **Backend:** new `triggerTx` filter (any trigger type: DEPOSIT, REDEEM, REDEEM_IN_KIND), alongside the unchanged `depositTx`. New operator script `keeper:cursor:advance` for RPC retention gaps (see [Keeper README](../../backend/src/background/keeper/README.md#operator-backfill-rpc-retention-gap)).

## Live verification (2026-11-21, Stellar Testnet)

The UI was driven in Chrome; the investor (`GCZH5L…CENN`) approved each signature in **Varial**.

### 1. Keeper cursor gap

The worker cursor was at ledger 5553024; RPC retention started at 5729031. `keeper:cursor:advance` dry run → reviewed → `--confirm`:

| Gate                                         | Evidence                                                |
| -------------------------------------------- | ------------------------------------------------------- |
| Unresolved intents / unprocessed events      | 0 / 0                                                   |
| Latest archived vault event (Stellar Expert) | ledger 5552849 (week-2 final `redeem_in_kind`) ≤ cursor |
| RPC `getEvents` scan                         | 5729051 to 5850055, 13 pages, **0 events**              |
| Applied                                      | cursor → 5850055 (compare-and-set)                      |

The worker then resumed with no gap error. `triggerTx` returned the 4 week-2 SELL legs for the drain-reserve **redeem**, which the old `depositTx` filter cannot return (0).

### 2. Deposit 2 USDC

| Item                          | Value                                                                                                                                             |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Transaction                   | [437a64ff…](https://stellar.expert/explorer/testnet/tx/437a64ff6eb0ae0ddac160a427fb0d2d843b3c705fd6410ef6886cca924e70f3), ledger 5850166, SUCCESS |
| Quote / minted (return value) | 0.0046189 / **0.0046189 uIDX** (NAV/share 433 at $100 mock prices with near-zero supply)                                                          |
| Fee                           | Estimated 3.42 XLM; charged 2.976 XLM (storage rent after 17 idle days); signed after the 2–10 XLM confirmation                                   |

Keeper BUY legs (each 0.45 USDC → 0.0044999 stock, min 0.0044549):

| Leg | Asset | Transaction                                                                                                              |
| --- | ----- | ------------------------------------------------------------------------------------------------------------------------ |
| 0   | SPY   | [7e1e729a…](https://stellar.expert/explorer/testnet/tx/7e1e729aa3de4624bd0a707561370fb6b007ce895cddbcf76de494e795eb0660) |
| 1   | TSLA  | [0d314cf6…](https://stellar.expert/explorer/testnet/tx/0d314cf665ef603e810aabb31b8c6d266f1d211972724636a1d990620ff87f82) |
| 2   | NVDA  | [57151fd9…](https://stellar.expert/explorer/testnet/tx/57151fd967d74efe92c1dd73f6106ee617d1d2051bd6f9a516f6832ef910d9e5) |
| 3   | AAPL  | [538c1a17…](https://stellar.expert/explorer/testnet/tx/538c1a1783f4bad642b00488b3844575f9187092ec9bff646e2c41290bb65004) |

After the rebalance, the basket is exactly on target: USDC 10.00%, each stock 22.49% (target 22.50%).

**Incident and recovery.** The first leg's prepared fee was about 1.72 XLM (rent), which exceeds the worker's default 1-XLM ceiling. Pre-send validation marked it **FAILED** (no hash, never sent), and the UI correctly showed _"A Keeper swap needs operator review"_. Recovery followed the runbook:

1. The worker was stopped.
2. `swap_record` simulation confirmed that all four intent IDs had no on-chain receipt.
3. Exactly that one row (`status=4`, `tx_hash IS NULL`) was set back to PLANNED, keeping its original intent ID (`updated_by='operator:week3-fee-override'`).
4. The worker was restarted with the process-local `UNIR_TESTNET_MAX_CALL_FEE_STROOPS=30000000` (3 XLM).

All 4 legs then CONFIRMED (SPY leg charged 1.49 XLM; the others about 0.013 XLM). Restart later workers **without** the override.

### 3. USDC redeem

| Item                         | Value                                                                                                                                             |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Transaction                  | [25fb3f2d…](https://stellar.expert/explorer/testnet/tx/25fb3f2d9745cd7bd0ce5d8e8a9f80fbc02d115462638af0119db58b9f8e2e5c), ledger 5850231, SUCCESS |
| Shares → USDC (return value) | 0.000231 uIDX → **0.1000224 USDC** (quote matched)                                                                                                |
| Keeper                       | _No swaps needed_ (cash stayed above 50% of the reserve); `triggerTx` returns 0 legs                                                              |

### 4. Other checks

- An in-kind preview (0.001 uIDX → 0.0227879 USDC + 0.0010255 of each stock) came from simulation; it was not submitted. The investor already had all four stock trustlines.
- The USDC redeem above idle liquidity shows the in-kind offer; the simulation maps to "insufficient idle USDC liquidity" (#12).
- Deposit above the balance is blocked client-side. Quotes need no signature.
- Recent activity is persisted per address (hashes only). Both transactions are listed with their tracker state.
- At 390 px and 1440 px there is no horizontal page overflow; the basket table scrolls inside its card.
- **Not exercised live:** wallet on the wrong network, wallet rejection, backend-down tracker, and light theme. The wallet/network/error mappings, unknown-outcome, restore, fee-cap and tampered-signature paths are covered by `frontend/tests/invest.test.mjs` (mocked RPC/wallet).

## Run locally

```sh
docker compose -f backend/docker-compose.yml up -d
pnpm --filter @unir/backend migration:up && pnpm --filter @unir/backend build
KEEPER_ENABLED=true pnpm --filter @unir/backend start:prod      # API :3002 (CORS allows :3003)
KEEPER_ENABLED=true pnpm --filter @unir/backend start:bg:prod   # Keeper worker
pnpm --filter @unir/frontend dev                                # http://localhost:3003/invest
```

If the worker reports `Keeper event history gap`, follow the cursor-advance procedure. If a leg fails with a fee-ceiling pre-send error, apply the operator procedure above; never clear SUBMITTED/unknown outcomes.

## Offline verification

```sh
pnpm --filter @unir/backend typecheck && pnpm --filter @unir/backend lint:ci
pnpm --filter @unir/backend test --runInBand && pnpm --filter @unir/backend build
pnpm --filter @unir/frontend typecheck && pnpm --filter @unir/frontend lint:ci && pnpm --filter @unir/frontend knip
pnpm --filter @unir/frontend test && pnpm --filter @unir/frontend build
```

Results: backend **381 tests / 35 suites**; frontend **26 node tests**; typecheck, lint, knip and production builds pass. No keys, signed XDR or local journals are committed. Cursor-advance evidence and worker logs remain in the ignored `backend/.contracts-testnet/`.

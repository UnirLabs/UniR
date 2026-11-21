# Standalone TESTNET contract scripts

These scripts use the existing Stellar SDK and `@nestjs/config`, not a Nest application. Deployment/upgrade and week-1 smoke need no database or worker. **Week-2 smoke requires PostgreSQL, Redis and the actual Nest Keeper**; it submits only investor transactions. The oracle is an **unsigned mock**; never use these scripts/contracts with real funds or mainnet keys.

## Run from repository root, after deployment approval

```sh
pnpm --filter @unir/backend contracts:deploy:testnet
pnpm --filter @unir/backend contracts:e2e:testnet
# Explicitly opt into replacing an existing deployment:
pnpm --filter @unir/backend contracts:deploy:testnet --fresh
```

All scripts support `--help` without contacting RPC. `env-cmd` reads `backend/.env`. Supply the existing `STELLAR_NETWORK=TESTNET`, exact testnet passphrase, HTTPS RPC URL, and true USDC asset/SAC settings. `UNIR_ADMIN_SECRET_KEY` signs deployments and mock-stock mints; `UNIR_INVESTOR_SECRET_KEY` signs investor transactions. Use distinct, already XLM-funded accounts. The investor needs at least 3 testnet USDC and XLM reserves for four trustlines. No USDC is minted by these scripts.

Deployment reads the **already-built** `contracts/target/wasm32v1-none/release/{unir_mock_pyth_lazer,unir_index_vault}.wasm`. It creates the unsigned oracle, issuer-admin classic AAPL/NVDA/TSLA/SPY SACs if absent, and a vault with weights 2500, max price age 300s, name `UniR US Leaders Index`, symbol `uIDX`. Constructor arguments come from the WASM spec. It writes `contracts/deployments/testnet.json` **only at runtime**, after every transaction is confirmed `SUCCESS`. The manifest contains only public network/account/contract/feed/WASM data and receipts. No RPC URLs, private keys, signatures or signed transactions are written.

## Safety and reruns

- Environment and live RPC passphrases must both match TESTNET. RPC is rechecked before each signature.
- Source-account Soroban auth only; the envelope is signed by that same source. Local signature verification precedes send.
- Default ceiling: 1 XLM total prepared fee per call, 5 XLM for WASM upload rent. The approved exact in-place upgrade has a separately target-bound 10-XLM allowance. An explicitly approved `UNIR_TESTNET_MAX_CALL_FEE_STROOPS` override may raise normal calls to at most 10 XLM with exact TESTNET configuration. Transaction validity is 120 seconds; RPC requests 20 seconds; polling 150 seconds plus an in-flight request. No automatic restoration spending.
- Public transaction hashes are synchronously journaled **before send** under `backend/.contracts-testnet/`. `PENDING`/`DUPLICATE` is never treated as success.
- Deployment reruns reconcile a recorded hash; they never create a replacement transaction for an ambiguous outcome. `--fresh` resumes an incomplete deployment journal instead of discarding it. `FAILED` or unresolved receipts stop execution. Do not delete journals to bypass this safeguard.
- A default deploy preserves an existing manifest. To resume an interrupted `--fresh` deployment while the old manifest remains, pass `--fresh` again. Previous manifests and completed deployment journals are archived locally when replaced.
- A lock serializes the scripts. If killed, confirm no script is running and reconcile all public receipts before manually removing `backend/.contracts-testnet/scripts.lock`.
- If a receipt remains `NOT_FOUND`, do **not** infer non-execution, especially outside RPC retention. Reconcile its hash/time bounds/account sequence using a reliable source before any operator-directed recovery. No automatic retry/replacement is provided.
- Week-1 E2E is intentionally single-use per vault, including interrupted runs. It refuses any existing E2E journal, shares, custody balances or virtual-share dust. Inspect/reconcile a stopped run, then explicitly deploy a fresh vault rather than compounding the fixture.

## Week-2 upgrade and actual-worker smoke

```sh
pnpm --filter @unir/backend contracts:upgrade:testnet
# After applying the keeper migration and starting its worker/API:
pnpm --filter @unir/backend contracts:e2e:week2:testnet
```

Upgrade preserves the existing vault address/state, registers USDC and four stock
markets, and stocks Mock SODAX with five units of each issuer-controlled asset.
It never mints USDC. `--fresh` is rejected; recorded hashes reconcile before new
actions. Existing matching v2 deployments verify without signing/submitting.

The smoke needs at least 4 testnet USDC and checks four deposits, 16 actual Keeper
buys, reserve-refill sells and USDC/in-kind redemptions. It verifies source
signatures, transaction arguments, receipts and custody. Journal/report paths are
`backend/.contracts-testnet/e2e-week2-<vault>.json` / `.report.json`; the final
report is also `week2-latest-report.json`. Preflight funding and trustlines before
the single-use run. **Never delete journals or resend an ambiguous transaction.**

The completed run is not repeatable. For interrupted runs, `--resume-empty` only
allows zero transaction entries; `--resume-confirmed` only accepts incomplete
deposit-stage SUCCESS receipts after chain envelope/ledger/return verification.
Original snapshots are retained and prior deposits are not resent. Withdrawal-
stage, completed and unresolved runs reject; no generic `--resume` is supported.
RPC protocol 30 omits the old event success flag and uses AddressV2 auth; the
verifier handles both without relaxing actual SUCCESS/receipt/source checks.

See the [complete runbook and evidence](../../../../docs/week2-sodax-keeper.md).

## Week-4 final acceptance smoke

```sh
# API + Keeper worker running (KEEPER_ENABLED=true). Fee override only after explicit approval.
UNIR_SMOKE_API_URL=http://localhost:3002 \
  pnpm --filter @unir/backend contracts:e2e:week4:testnet
```

The script signs only investor transactions; every swap must come from the real worker. It works against the current live vault, even one with an existing supply, and leaves earlier investor positions untouched.

1. **Preflight:** WASM hashes, `execution_config()`, investor trustlines, ≥ 2 USDC, and a Keeper API (`UNIR_SMOKE_API_URL`, HTTPS or `http://localhost`) that is enabled and ready with zero PLANNED/SUBMITTED/FAILED/EXPIRED intents. The Keeper seed is never loaded.
2. **Deposit:** 2 USDC with `min_shares` set to the exact quote. Wait for 4 BUY fills, each verified the same way as in week 2 (signer, envelope, receipt, custody and AM deltas).
3. **API cross-check:** every fill is looked up by intent ID (`/v1/keeper/intents/<id>`). The trigger attribution, including `triggerTx` row counts, is recorded rather than assumed.
4. **Negatives:** simulation-only deposit slippage (#11) and redeem above idle cash (#12), with custody unchanged.
5. **Redeem:** a USDC redeem that drains 90% of idle cash, then 4 SELL fills that restore the reserve.
6. **Exit:** an in-kind exit of this run's remaining shares. The final investor shares and supply equal their starting values.

Journal and report: `backend/.contracts-testnet/e2e-week4-<vault>.json` and `.report.json`. The run is single-use.

- `--resume-empty` is allowed only when zero transactions were recorded.
- `--resume-confirmed` is allowed only for a STOPPED report whose recorded `deposit` / `redeem-drain-reserve` receipts are all SUCCESS. Each one is re-verified on chain (hash, source, ledger, method, arguments, return value) before anything else happens, the original snapshots are reused, and nothing is resent.
- In-kind or unresolved receipts are never resumed.

The completed run is published as [`contracts/deployments/testnet-week4-smoke.json`](../../../../contracts/deployments/testnet-week4-smoke.json). Shared read/verification helpers live in `smoke-kit.ts`; week 2 uses them too.

## Historical week-1 assertions and reports

E2E deposits 2 USDC, mints 0.005 of each mock stock directly to the vault at $100 (adds $2 NAV), then deposits 1 USDC for fewer shares per USDC. It checks exact balances, custody NAV, NAV/share, minted shares, confirmed receipts and source-account auth. Negative tests are **simulation-only**, assert exact root `VaultError` codes (stale=7, older per-feed=9, slippage=11, insufficient liquidity=12), and compare all balances, supply and vault instance storage before/after. Slippage tests include the >1bp floor-rounding rejection with nonzero computed shares.

It then redeems 0.5 shares for USDC, creates missing stock trustlines, and redeems all remaining shares in kind. Expected payouts are `(usdc_balance + 1) * shares / (supply + 1)` for USDC and `stock_balance * shares / (supply + 1)` for stocks; virtual-share dust is asserted, not swept. Payloads use current ledger/wall microsecond timestamps for each operation (with intentional stale/older fields only in negative cases).

Public incremental reports live at `backend/.contracts-testnet/e2e-<vault>.report.json`, with named balance/NAV snapshots, assertions, rejection classifications, confirmed hashes and Stellar Expert links. A stopped run retains its report and journal. Raw SDK errors/stacks and credentials are never logged.

## Offline verification

```sh
pnpm --filter @unir/backend typecheck
pnpm --filter @unir/backend exec eslint 'src/scripts/contracts/*.ts'
pnpm --filter @unir/backend test --runInBand src/scripts/contracts
```

Encoder tests use golden LE wire vectors and range boundaries. Safety tests mock RPC while using real SDK transaction construction/signatures; they cover wrong networks, fee caps, auth, redaction, confirmation, and ambiguous-outcome reruns. They perform no live network operations.

# Week 2 — Mock SODAX, durable Keeper and tracking API

> **Archived — SOW 1 (26 Oct–24 Nov 2026), closed 2026-12-03.** Frozen record; only relative links were updated. Package index: [SOW 1 handover](README.md). Current operations: [runbook](../runbook.md).

> **TESTNET MOCK ONLY.** Unsigned Mock Pyth, fixed $100 prices and issuer-controlled stocks are not production feeds/assets. Atomic mock fills are not real SODAX cross-chain settlement. Do not use real funds.

## Completed live evidence

Smoke completed **2026-11-04 10:25:29 UTC** with **499 distinct assertions**:

- Four 1-USDC deposits → **16 BUY swaps**, four per deposit.
- Reserve-draining USDC redemption → **4 SELL swaps**, restoring the full 10% reserve within integer rounding tolerance.
- Another USDC redemption and final in-kind redemption succeeded. Final real supply and investor shares are **zero**; virtual-share dust remains (32 USDC stroops, one unit of each stock), never swept.
- All swaps were submitted by the actual Nest background Keeper. Evidence checks successful transaction envelopes/signatures, signer, `execute_swap` arguments, stored receipts and actual custody deltas—not just event emission or hypothetical NAV.
- Negative simulations: replay **16**, reserve breach **18**, non-constituent **17**, slippage **11**, and missing Keeper address authorization. All leave custody/supply unchanged. The authorization case records `ADDRESS_AUTH_REQUIRED`; simulation records required auth rather than enforcing a signature, so it was **never signed/submitted**. Strict-auth rejection is additionally covered by Rust tests.
- API: **20 CONFIRMED**, zero PLANNED/SUBMITTED/FAILED/EXPIRED; four legs returned for each deposit filter, detail lookup succeeds, malformed/unknown IDs return 422/404. `ready` is read-model readiness, **not worker liveness**.

Public artifacts (no private keys or signed envelopes):

- [v2 manifest and 14 upgrade/setup receipts](../../contracts/deployments/testnet.json); complete v1 manifest retained in `history`.
- [Pre-upgrade preservation snapshot](../../contracts/deployments/sow-1/testnet-week2-upgrade-snapshot.json). The upgrade script compares the post-upgrade state to this snapshot before publishing v2.
- [Smoke: investor receipts, 20 fills, assertions and balance/NAV snapshots](../../contracts/deployments/sow-1/testnet-week2-smoke.json).
- [API evidence](../../contracts/deployments/sow-1/testnet-week2-keeper-api.json).
- [Sanitized worker transitions: 20 SUBMITTED → 20 CONFIRMED](../../contracts/deployments/sow-1/testnet-week2-keeper-dispatcher.json).
- [Unchanged week-1 smoke](../../contracts/deployments/sow-1/testnet-smoke.json).

### Addresses and representative Stellar Expert links

| Item                          | Address / transaction                                                                                                                                                 |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vault — unchanged from week 1 | [CDFBRYZCIFR6AHKKOACI6VWMULCBPEIMC6UAK6KJMQSV5N7AP5VEVXIW](https://stellar.expert/explorer/testnet/contract/CDFBRYZCIFR6AHKKOACI6VWMULCBPEIMC6UAK6KJMQSV5N7AP5VEVXIW) |
| Mock SODAX                    | [CA57ZHJABUDXMJHZOHLTP5E4HJM4ZXRORWYNHJWP5AEMJYEWHDQLKL5J](https://stellar.expert/explorer/testnet/contract/CA57ZHJABUDXMJHZOHLTP5E4HJM4ZXRORWYNHJWP5AEMJYEWHDQLKL5J) |
| Keeper                        | [GDUP7CGETI5P6DHWHCYFJBA7RE57B66WTX3XFWM6XDLXBN3CZNVK2AFZ](https://stellar.expert/explorer/testnet/account/GDUP7CGETI5P6DHWHCYFJBA7RE57B66WTX3XFWM6XDLXBN3CZNVK2AFZ)  |
| In-place upgrade              | [0d1eb5ff…](https://stellar.expert/explorer/testnet/tx/0d1eb5ffbe408b406834b2fe737afdd76c422d96d6c18da1812581b472deb3f4)                                              |
| First deposit                 | [0b176ff4…](https://stellar.expert/explorer/testnet/tx/0b176ff4020fecd691a056157c1117c3ce6010d835b67a6a93840ab3b85e8fa1)                                              |
| First Keeper buy              | [460ea7c4…](https://stellar.expert/explorer/testnet/tx/460ea7c474bb091c02700a199a0930db72accd08414e3625661b45cc73244b69)                                              |
| First Keeper sell             | [fef4f953…](https://stellar.expert/explorer/testnet/tx/fef4f953d5bead9be6a46fc29e2963a2d28700d7ba2253ec12db5b1c44bbace5)                                              |
| Redeem after refill           | [4ffd3e4c…](https://stellar.expert/explorer/testnet/tx/4ffd3e4c3923c40e2d9150e78c41645734380ad3e01d509665869bf9c0e0b842)                                              |
| Final in-kind redeem          | [9ddaef23…](https://stellar.expert/explorer/testnet/tx/9ddaef23afd42969529b9390aebef3ad43675e167ea625e718cb3c4c8ea08aee)                                              |

Execution began at ledger **5551780**. Reserve **1000 bps**, max slippage **100 bps**, zero mock fee, and equal 2500-bps stock weights. Frontend address/configuration required **no change**.

## Operating the existing deployment

1. Keep TESTNET passphrase/RPC/USDC settings from `backend/.env.example`. Store three **distinct** admin/investor/Keeper seeds only in ignored local configuration. Fund Keeper/admin with Friendbot XLM; the investor needs at least 4 testnet USDC, fee XLM and stock trustline reserves. Scripts never mint USDC.
2. Build contracts before deployment/tests. Stop external vault activity and the worker during an upgrade. `contracts:upgrade:testnet` upgrades the existing address, reconciles every recorded hash first, and atomically publishes v2 only after state preservation checks. With a matching v2 manifest, it verifies and sends **nothing**. `--fresh` is forbidden.
3. Start project Postgres/Redis and apply generated migrations (no database reset):

```sh
docker compose -f backend/docker-compose.yml up -d
pnpm --filter @unir/backend migration:up
pnpm --filter @unir/backend build
# Separate terminals; API imports no signer or queue:
KEEPER_ENABLED=true pnpm --filter @unir/backend start:prod
KEEPER_ENABLED=true pnpm --filter @unir/backend start:bg:prod
```

`KEEPER_ENABLED` defaults false. The API and worker are separate processes; enabling read-model status does not make the API sign. The package `.env` supplies database/cache ports; the verification used project Postgres **5445**, Redis **6395**. Migration `1793778356101-keeper.ts` was generated by TypeORM and applied successfully.

4. Verify read endpoints: `/v1/keeper/status`, `/v1/keeper/intents?status=3`, `/v1/keeper/intents/<intentId>`. Inspect cursor age, unresolved statuses and worker logs separately; readiness is not a heartbeat.
5. **Do not rerun the completed smoke.** It is journaled and single-use. A new approved fixture requires an explicit operator plan; deleting journals or replacing the live vault is not recovery.

### Spending and recovery limits

Normal prepared calls cap at **1 testnet XLM**; uploads cap at **5 XLM**. This rollout required separate operator approvals: **10 XLM for the exact upgrade**, and at most **10 XLM per smoke deposit/swap/redeem**. The upgrade exception is bound to its label, admin signer, vault method/address and WASM hash. The call override is process-local and requires exact TESTNET configuration:

```sh
# Only after fee approval, for a NEW authorized fixture, not the completed run:
UNIR_TESTNET_MAX_CALL_FEE_STROOPS=100000000 pnpm --filter @unir/backend contracts:e2e:week2:testnet
# Give the concurrently running worker the same approved process override if needed.
```

Ceilings are maximum prepared fees, **not quoted spend**. Receipt `feeStroops` records the prepared envelope fee, not necessarily the final charged fee. Keep the 1-XLM default; never silently raise limits or enable automatic restoration spending.

Hashes are persisted **before send**. Unknown outcomes are never resent. Retain all ignored journals under `backend/.contracts-testnet/`; reconcile public hash, source, bounds, ledger and on-chain receipt. `--resume-empty` permits only an incomplete journal with **zero** transaction entries. `--resume-confirmed` permits only a stopped **deposit-stage** run whose every recorded hash is SUCCESS, rechecks the actual chain envelope/ledger/return value, and uses original snapshots without repeating deposits. It rejects unresolved, completed or withdrawal-stage runs. No generic `--resume` or `--fresh` smoke mode exists.

During verification, the first deposit's four fills were already confirmed when an outdated event-success-field check timed out. A second check needed fresh per-simulation prices; protocol 30 also returns `sorobanCredentialsAddressV2`. The verifier was corrected and the confirmed journal reconciled; **no deposit was resent**. Regression tests cover missing success flags, legacy/V2 auth and conservative resume gates. The final SUCCESS report retains the original deposit hashes and initial snapshots.

Keeper architecture/recovery: [worker guide](../../backend/src/background/keeper/README.md). API semantics: [read API](../../backend/src/api/keeper/README.md). Script safeguards: [contract scripts](../../backend/src/scripts/contracts/README.md).

## Offline verification

```sh
pnpm --filter @unir/backend typecheck
pnpm --filter @unir/backend lint:ci
pnpm --filter @unir/backend test --runInBand
pnpm --filter @unir/backend build
pnpm --filter @unir/frontend typecheck
pnpm --filter @unir/frontend lint:ci
pnpm --filter @unir/frontend build
cd contracts
cargo test --workspace --locked
stellar contract build --locked
cargo test --workspace --features wasm-tests --locked
cargo clippy --workspace --all-targets --features wasm-tests --locked -- -D warnings
cargo fmt --all --check
```

Final verification passed **364 backend tests** (37 suites), backend/frontend typecheck, lint and production builds. The WASM-enabled suite has **72 tests**, including a real historical-WASM upgrade rehearsal (immutable fixture provenance), strict nested SAC authorization, replay/archive semantics and failure rollback. No generated build output, keys, local journals or signed envelopes belong in version control.

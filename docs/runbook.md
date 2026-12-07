# UniR operator runbook (Stellar Testnet)

> **TESTNET MOCK ONLY.** Never use mainnet keys or real funds. Never commit `.env` files, private keys, signed XDR or the local journals in `backend/.contracts-testnet/`.

This page brings the operational procedures into one place. The detailed safety rules stay in the linked component guides:

- Contracts, accounting and build: [`contracts/README.md`](../contracts/README.md)
- Contract scripts (deploy, upgrade, smokes, journals): [`backend/src/scripts/contracts/README.md`](../backend/src/scripts/contracts/README.md)
- Keeper worker and recovery: [`backend/src/background/keeper/README.md`](../backend/src/background/keeper/README.md)
- Read APIs: [Keeper](../backend/src/api/keeper/README.md), [vault NAV history and activity](../backend/src/api/vault/README.md), [portfolio](../backend/src/api/portfolio/README.md)
- Investor app: [`frontend/README.md`](../frontend/README.md)
- Architecture and addresses: [`docs/architecture.md`](architecture.md)
- Milestone evidence (SOW 1 runs, journals, incidents): [`docs/sow-1/`](sow-1/README.md)

## 1. Prerequisites

| Tool        | Version                                            |
| ----------- | -------------------------------------------------- |
| Node.js     | 24                                                 |
| pnpm        | 12.16.1 (`pnpm install` from the root)             |
| Rust        | 1.91.1 + `wasm32v1-none` (`rust-toolchain.toml`)   |
| Stellar CLI | 28.1.0                                             |
| Docker      | Postgres 17 + Redis (`backend/docker-compose.yml`) |

Local configuration (ignored by git):

- `backend/.env`: copy `backend/.env.example`. Keep `STELLAR_NETWORK=TESTNET`, the exact Testnet passphrase, an HTTPS RPC URL and the USDC code/issuer/SAC values. Set `APP_PORT=3002` and `APP_CORS_ORIGIN=http://localhost:3002,http://localhost:3003`. Use three **distinct** Testnet seeds: `UNIR_ADMIN_SECRET_KEY`, `UNIR_INVESTOR_SECRET_KEY` and `UNIR_KEEPER_SECRET_KEY` (the keeper key must match the manifest `keeper`).
- `frontend/.env`: `NEXT_PUBLIC_SITE_URL=http://localhost:3003`, `NEXT_PUBLIC_API_URL=http://localhost:3002`, `NEXT_PUBLIC_STELLAR_NETWORK=TESTNET`, `NEXT_PUBLIC_STELLAR_RPC_URL=https://soroban-testnet.stellar.org`.

Fund the admin and Keeper with Friendbot XLM. The investor also needs testnet USDC from Circle's faucet (no script mints USDC), and trustlines for USDC and the four mock stocks.

## 2. Start the stack

```sh
docker compose -f backend/docker-compose.yml up -d
pnpm --filter @unir/backend migration:up      # no database reset
pnpm --filter @unir/backend build
# separate terminals
KEEPER_ENABLED=true pnpm --filter @unir/backend start:prod      # API :3002 (read-only, no signer)
KEEPER_ENABLED=true pnpm --filter @unir/backend start:bg:prod   # Keeper worker (signer)
pnpm --filter @unir/frontend dev                                # http://localhost:3003
```

Optional settings in `backend/.env`:

- `KEEPER_MODE=observe`: ingest vault events only (activity and portfolio reads) without loading the Keeper key. **Use this locally whenever the hosted Keeper is signing**; two `execute` Keepers on one key in different databases are not locked against each other.
- `NAV_HISTORY_ENABLED=true` (`NAV_HISTORY_INTERVAL_MS`, default 10 min): the background process samples NAV/share into `nav_snapshot` for the `/vault` chart. Run `pnpm --filter @unir/backend nav:backfill` (dry run) and then `--apply` to fill the history from the deployment date.
- `MOCK_PRICE_SOURCE=yahoo` (default) or `fixed` ($100, for deterministic smokes).

Health checks:

- `curl localhost:3002/v1/keeper/status`: expect `enabled: true`, `ready: true`, a cursor `lastLedger` that keeps moving, and zero `PLANNED`/`SUBMITTED`/`FAILED`/`EXPIRED`. `ready` reflects the read model, **not** worker liveness, so also watch the cursor timestamp and the worker log.
- `curl localhost:3002/v1/oracle/prices`: `source` should be `yahoo`, with no `stale` feeds; `fallback` means the upstream quotes are unavailable.
- `curl "localhost:3002/v1/vault/nav-history?range=1D"`: points appear once the sampler or the backfill has run.
- Open `/vault` (live NAV and chart, no wallet needed; connect a Testnet wallet in the trade panel to deposit or redeem) and `/portfolio`.

## 3. Deployment state

The contracts are already deployed (v1) and were upgraded in place to v2 (see [SOW 1](sow-1/README.md#deployed-contracts-stellar-testnet)). **Do not redeploy** to run a demo. To verify the deployment without spending anything:

```sh
cd contracts && stellar contract build --locked
shasum -a 256 target/wasm32v1-none/release/*.wasm   # must equal wasmHashes in deployments/testnet.json
```

Every smoke also compares the on-chain WASM hashes and `execution_config()` before it signs anything. Commands for a deliberate new deployment or upgrade (`contracts:deploy:testnet --fresh`, `contracts:upgrade:testnet`) and their journals are described in the [scripts guide](../backend/src/scripts/contracts/README.md). If you replace a deployment, update `frontend/src/config/contracts.config.ts` and the current milestone's evidence docs together.

## 4. Acceptance smokes

Smokes are live Testnet runs that sign real transactions. Each one is **single-use per vault**, journaled under `backend/.contracts-testnet/` and never resends an unknown outcome. Run one only with explicit approval, and only with the API and worker running as in §2 (the Keeper must be in `execute` mode for the swap smokes, and `MOCK_PRICE_SOURCE=fixed` gives deterministic $100 prices).

| Script                        | Purpose                                                                                            | Needs DB + Keeper | Recorded run                                                                                |
| ----------------------------- | -------------------------------------------------------------------------------------------------- | ----------------- | ------------------------------------------------------------------------------------------- |
| `contracts:e2e:testnet`       | Vault lifecycle without swaps: deposits, NAV-priced mint, USDC and in-kind redeem, negatives       | No                | [SOW 1 week 1](sow-1/week1-vault-oracle.md#historical-week-1-on-chain-evidence--2026-10-31) |
| `contracts:e2e:week2:testnet` | 4 deposits → 16 Keeper BUYs, reserve drain → 4 SELLs, redemptions, API cross-check                 | Yes               | [SOW 1 week 2](sow-1/week2-sodax-keeper.md#completed-live-evidence)                         |
| `contracts:e2e:week4:testnet` | Final acceptance: deposit, 4 BUYs, reserve-draining redeem, 4 SELLs, in-kind exit, on a live vault | Yes               | [SOW 1 week 4](sow-1/week4-final-smoke.md)                                                  |

Commands, preflight checks and the `--resume-empty` / `--resume-confirmed` rules are in the [scripts guide](../backend/src/scripts/contracts/README.md). Copy a reviewed SUCCESS report to `contracts/deployments/sow-<n>/` for the current milestone. The recorded SOW 1 runs are complete; do not rerun them on this vault.

## 5. Incident procedures

| Symptom                                                              | Action                                                                                                                                                                                                                                                                                                                                                                                                                          |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Worker logs `Keeper event history gap; manual backfill required`     | The worker was stopped for longer than RPC retention (about 7 days). Stop the worker. Run `pnpm --filter @unir/backend keeper:cursor:advance` (a dry run that writes evidence), review the evidence, then run it again with `--confirm`. Alternatively, point `STELLAR_RPC_URL` at a provider with enough retention. [Details](../backend/src/background/keeper/README.md#operator-backfill-rpc-retention-gap)                  |
| A leg is `FAILED` with a fee-ceiling pre-send error (no `txHash`)    | Stop the worker. Use a `swap_record` simulation to prove the intent has no on-chain receipt. Then move **only** that row (`status=4`, `tx_hash IS NULL`) back to PLANNED, keeping its intent ID and an operator `updated_by`. Restart the worker with the approved process-local `UNIR_TESTNET_MAX_CALL_FEE_STROOPS`, then restart it again without the override. [SOW 1 example](sow-1/week3-investor-app.md#2-deposit-2-usdc) |
| A leg is `SUBMITTED` / `NOT_FOUND`, or a script receipt is `PENDING` | Never resend or clear it. Reconcile the recorded hash (source, time bounds, ledger, on-chain receipt). Outside RPC retention, the intent stays manual. The worker blocks new signing until it is resolved.                                                                                                                                                                                                                      |
| Simulation needs restoration / large rent fee                        | No automatic restore spending. The UI signs a separate `RestoreFootprint` only after the investor approves it. Scripts stop and need an explicit operator decision.                                                                                                                                                                                                                                                             |
| `scripts.lock` exists                                                | Confirm that no script is running and that every public receipt is reconciled before you delete the lock.                                                                                                                                                                                                                                                                                                                       |
| Testnet reset (addresses gone)                                       | Reconcile the old journals, deploy fresh with `--fresh` using newly funded accounts, then update the manifest, the frontend config and the current milestone's evidence docs together. The historical Stellar Expert links will no longer resolve.                                                                                                                                                                              |

## 6. Offline verification

```sh
pnpm --filter @unir/backend typecheck && pnpm --filter @unir/backend lint:ci
pnpm --filter @unir/backend test --runInBand && pnpm --filter @unir/backend build
pnpm --filter @unir/frontend typecheck && pnpm --filter @unir/frontend lint:ci && pnpm --filter @unir/frontend knip
pnpm --filter @unir/frontend test && pnpm --filter @unir/frontend build
cd contracts
cargo test --workspace --locked
stellar contract build --locked
cargo test --workspace --features wasm-tests --locked
cargo clippy --workspace --all-targets --features wasm-tests --locked -- -D warnings
cargo fmt --all --check
```

CI runs the same checks: two TypeScript jobs and one contracts job, which includes WASM size limits for all three contracts.

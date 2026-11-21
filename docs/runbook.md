# UniR operator runbook (Stellar Testnet)

> **TESTNET MOCK ONLY.** Never use mainnet keys or real funds. Never commit `.env` files, private keys, signed XDR or the local journals in `backend/.contracts-testnet/`.

This page brings the operational procedures into one place. The detailed safety rules stay in the linked component guides:

- Contracts, accounting and build: [`contracts/README.md`](../contracts/README.md)
- Contract scripts (deploy, upgrade, smokes, journals): [`backend/src/scripts/contracts/README.md`](../backend/src/scripts/contracts/README.md)
- Keeper worker and recovery: [`backend/src/background/keeper/README.md`](../backend/src/background/keeper/README.md)
- Keeper read API: [`backend/src/api/keeper/README.md`](../backend/src/api/keeper/README.md)
- Investor app: [`frontend/README.md`](../frontend/README.md)
- Architecture and addresses: [`docs/architecture.md`](architecture.md)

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

Health checks:

- `curl localhost:3002/v1/keeper/status`: expect `enabled: true`, `ready: true`, a cursor `lastLedger` that keeps moving, and zero `PLANNED`/`SUBMITTED`/`FAILED`/`EXPIRED`. `ready` reflects the read model, **not** worker liveness, so also watch the cursor timestamp and the worker log.
- Open `/vault` (read-only NAV, no wallet needed) and `/invest` (connect a wallet that is on Testnet).

## 3. Deployment state

The contracts are already deployed (week 1) and were upgraded in place (week 2). **Do not redeploy** to run a demo. To verify the deployment without spending anything:

```sh
cd contracts && stellar contract build --locked
shasum -a 256 target/wasm32v1-none/release/*.wasm   # must equal wasmHashes in deployments/testnet.json
```

Every smoke also compares the on-chain WASM hashes and `execution_config()` before it signs anything. Commands for a deliberate new deployment or upgrade (`contracts:deploy:testnet --fresh`, `contracts:upgrade:testnet`) and their journals are described in the [scripts guide](../backend/src/scripts/contracts/README.md). If you replace a deployment, update `frontend/src/config/contracts.config.ts` and the evidence docs together.

## 4. Final acceptance smoke (week 4)

`contracts:e2e:week4:testnet` signs **only investor** transactions. The real Keeper worker must perform every swap. It runs against the current live vault, which may already have a supply, and leaves any earlier investor position untouched. The steps:

1. Preflight checks: WASM hashes, execution config, trustlines, ≥ 2 USDC, and an idle Keeper API.
2. Deposit 2 USDC; the minted shares must equal the exact NAV quote.
3. Wait for 4 Keeper BUY legs. Each one is checked against the signer, envelope, receipt, custody delta and the API record.
4. Two simulation-only negatives: deposit slippage (#11) and redeem above idle cash (#12).
5. A USDC redemption that drains 90% of idle cash. Wait for 4 Keeper SELL legs and confirm the reserve is restored.
6. In-kind exit of the shares left from this run. The final investor shares and supply must equal their starting values.

```sh
# Worker and API running as in §2. Fee override only with explicit approval (≤ 10 XLM, process-local):
UNIR_SMOKE_API_URL=http://localhost:3002 \
UNIR_TESTNET_MAX_CALL_FEE_STROOPS=100000000 \
  pnpm --filter @unir/backend contracts:e2e:week4:testnet
```

- The journal and report are written to `backend/.contracts-testnet/e2e-week4-<vault>.json` and `.report.json`. Copy a reviewed SUCCESS report to `contracts/deployments/`.
- The run is **single-use per vault**. A stopped run can only be continued with:
  - `--resume-empty`: allowed only when no transaction was recorded.
  - `--resume-confirmed`: allowed only when the report is STOPPED and every recorded deposit/redeem is SUCCESS. Each hash, source, ledger, set of arguments and return value is re-verified on-chain first, and nothing is resent. The original snapshots are reused.
- If the worker also needs a higher fee ceiling (storage rent after a long idle period), start it with the same process-local override. **Restart it without the override afterwards.**

The completed run from 2026-11-21 is recorded in [`contracts/deployments/testnet-week4-smoke.json`](../contracts/deployments/testnet-week4-smoke.json). Do not rerun it: its journal is complete.

## 5. Incident procedures

| Symptom                                                              | Action                                                                                                                                                                                                                                                                                                                                                                                                                     |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Worker logs `Keeper event history gap; manual backfill required`     | The worker was stopped for longer than RPC retention (about 7 days). Stop the worker. Run `pnpm --filter @unir/backend keeper:cursor:advance` (a dry run that writes evidence), review the evidence, then run it again with `--confirm`. Alternatively, point `STELLAR_RPC_URL` at a provider with enough retention. [Details](../backend/src/background/keeper/README.md#operator-backfill-rpc-retention-gap)             |
| A leg is `FAILED` with a fee-ceiling pre-send error (no `txHash`)    | Stop the worker. Use a `swap_record` simulation to prove the intent has no on-chain receipt. Then move **only** that row (`status=4`, `tx_hash IS NULL`) back to PLANNED, keeping its intent ID and an operator `updated_by`. Restart the worker with the approved process-local `UNIR_TESTNET_MAX_CALL_FEE_STROOPS`, then restart it again without the override. [Week-3 example](week3-investor-app.md#2-deposit-2-usdc) |
| A leg is `SUBMITTED` / `NOT_FOUND`, or a script receipt is `PENDING` | Never resend or clear it. Reconcile the recorded hash (source, time bounds, ledger, on-chain receipt). Outside RPC retention, the intent stays manual. The worker blocks new signing until it is resolved.                                                                                                                                                                                                                 |
| Simulation needs restoration / large rent fee                        | No automatic restore spending. The UI signs a separate `RestoreFootprint` only after the investor approves it. Scripts stop and need an explicit operator decision.                                                                                                                                                                                                                                                        |
| `scripts.lock` exists                                                | Confirm that no script is running and that every public receipt is reconciled before you delete the lock.                                                                                                                                                                                                                                                                                                                  |
| Testnet reset (addresses gone)                                       | Reconcile the old journals, deploy fresh with `--fresh` using newly funded accounts, then update the manifest, the frontend config and the evidence docs together. The historical Stellar Expert links will no longer resolve.                                                                                                                                                                                             |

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

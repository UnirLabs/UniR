# UniR

**A 1-click tokenized equity index on Stellar Soroban.** You deposit USDC and the vault mints **uIDX** index shares (SEP-41) instantly at an on-chain NAV priced by a Pyth-style oracle. A Keeper then buys the equal-weight basket (AAPL, NVDA, TSLA, SPY) through a SODAX-style asset manager. Burn uIDX to redeem it for USDC or for the basket in kind.

> **TESTNET MOCK ONLY.** The oracle is an unsigned Mock Pyth whose payloads are anchored to delayed Yahoo Finance quotes via `GET /v1/oracle/prices` (falling back to last-known cached quotes or `$100` when unavailable; set `MOCK_PRICE_SOURCE=fixed` for deterministic `$100` smoke runs). The stocks are issuer-controlled mocks, and Mock SODAX fills atomically from its own inventory. The contracts are not audited. Do not use real funds or mainnet keys.

**Start here:** [Docs index](docs/README.md) · [Architecture](docs/architecture.md) · [Operator runbook](docs/runbook.md) · **Hosted Testnet demo:** [unir-stellar.vercel.app](https://unir-stellar.vercel.app/)

## Milestones

| Milestone                              | Status                                    | Entry point                                                                                                                                                    |
| -------------------------------------- | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SOW 1 — 30-day Instaward MVP (Testnet) | Complete (26 Oct – 24 Nov 2026), archived | [Handover and evidence](docs/sow-1/README.md) · [SOW](docs/sow-1/sow.md) · [final smoke: 250 assertions](contracts/deployments/sow-1/testnet-week4-smoke.json) |
| SOW 2                                  | Planning                                  | [docs/sow-2](docs/sow-2/README.md)                                                                                                                             |

Live vault / uIDX: [`CDFBRYZCIFR6AHKKOACI6VWMULCBPEIMC6UAK6KJMQSV5N7AP5VEVXIW`](https://stellar.expert/explorer/testnet/contract/CDFBRYZCIFR6AHKKOACI6VWMULCBPEIMC6UAK6KJMQSV5N7AP5VEVXIW). All addresses are in the [manifest](contracts/deployments/testnet.json) and in [architecture](docs/architecture.md#testnet-deployment).

## Repository layout

```text
backend/     NestJS API (read-only Keeper, vault, portfolio and oracle routes), background worker
             (Keeper, NAV sampler), Testnet scripts
frontend/    Next.js investor app (/vault, /portfolio; /invest redirects to /vault)
contracts/   Rust/Soroban workspace: index-vault, mock-pyth-lazer, mock-sodax, integration tests;
             deployments/testnet.json (live manifest) and deployments/sow-<n>/ (smoke evidence)
docs/        Architecture, runbook, and one self-contained folder per milestone (sow-1/, sow-2/)
packages/    Shared packages (only once real contract bindings/schemas are shared)
```

## Requirements

- Node.js 24, pnpm 12.16.1
- Docker (Postgres + Redis for the API/Keeper)
- Rust 1.91.1 and Stellar CLI 28.1.0 (contracts only)

## Quick start

```bash
pnpm install
docker compose -f backend/docker-compose.yml up -d
pnpm --filter @unir/backend migration:up && pnpm --filter @unir/backend build
KEEPER_ENABLED=true pnpm --filter @unir/backend start:prod      # API on :3002
KEEPER_ENABLED=true pnpm --filter @unir/backend start:bg:prod   # Keeper worker
pnpm --filter @unir/frontend dev                                # http://localhost:3003/vault
```

The first run needs local `backend/.env` and `frontend/.env` files with Testnet-only keys (never commit them); see [runbook §1](docs/runbook.md#1-prerequisites). `/vault` works with no backend and no wallet (falling back to `$100` mock prices when the API is unreachable; the chart and activity then show empty states). Depositing needs a Testnet wallet with testnet USDC, and the Keeper tracker degrades gracefully when the API is down. If the hosted Keeper is signing, run the local worker with `KEEPER_MODE=observe` (see [runbook §2](docs/runbook.md#2-start-the-stack)).

## Common commands

```bash
pnpm typecheck      # all TypeScript packages
pnpm lint
pnpm test
pnpm build

cd contracts
cargo test --workspace --locked
stellar contract build --locked
cargo test --workspace --features wasm-tests --locked
cargo clippy --workspace --all-targets --features wasm-tests --locked -- -D warnings
cargo fmt --all --check
```

The root pnpm commands cover only the TypeScript packages; CI has a separate contracts job.

## Dependencies and workspace

Add dependencies with a filter:

```bash
pnpm --filter @unir/backend add <package>
pnpm --filter @unir/frontend add <package>
```

Declare versions shared by several packages through `catalog:` in `pnpm-workspace.yaml`. Do not create `packages/shared` until real contract bindings or API schemas are shared.

## Commits

Use Conventional Commits with a required scope: `backend`, `frontend`, `shared`, `contracts`, `repo`, `ci`, `deps` or `docs`.

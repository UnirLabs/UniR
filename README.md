# UniR

**A 1-click tokenized equity index on Stellar Soroban.** You deposit USDC and the vault mints **uIDX** index shares (SEP-41) instantly at an on-chain NAV priced by a Pyth-style oracle. A Keeper then buys the equal-weight basket (AAPL, NVDA, TSLA, SPY) through a SODAX-style asset manager. Burn uIDX to redeem it for USDC or for the basket in kind.

> **TESTNET MOCK ONLY.** The oracle is an unsigned Mock Pyth whose payloads are anchored to delayed Yahoo Finance quotes via `GET /api/v1/oracle/prices` (falling back to last-known cached quotes or `$100` when unavailable; set `MOCK_PRICE_SOURCE=fixed` for deterministic `$100` smoke runs). The stocks are issuer-controlled mocks, and Mock SODAX fills atomically from its own inventory. The contracts are not audited. Do not use real funds or mainnet keys.

**Start here:** [Week-4 handover and evidence](docs/week4-handover.md) · [Architecture](docs/architecture.md) · [Operator runbook](docs/runbook.md) · [SOW](docs/sow_unir.docx.md)

## Status — all four SOW deliverables complete (Stellar Testnet)

| Week | Deliverable                                                  | Evidence                                                                                                                                             |
| ---- | ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | Soroban vault, SEP-41 shares, Mock Pyth, on-chain NAV        | [contracts/README.md](contracts/README.md), [smoke: 283 assertions](contracts/deployments/testnet-smoke.json)                                        |
| 2    | Mock SODAX, execution adapter, NestJS Keeper, tracking API   | [docs/week2-sodax-keeper.md](docs/week2-sodax-keeper.md), [smoke: 499 assertions, 16 buys + 4 sells](contracts/deployments/testnet-week2-smoke.json) |
| 3    | Next.js 1-click investor app (Varial/Freighter, Soroban RPC) | [docs/week3-investor-app.md](docs/week3-investor-app.md)                                                                                             |
| 4    | Testnet deployment, final E2E smoke, docs, runbook           | [docs/week4-handover.md](docs/week4-handover.md), [final smoke: 250 assertions](contracts/deployments/testnet-week4-smoke.json)                      |

Live vault / uIDX: [`CDFBRYZCIFR6AHKKOACI6VWMULCBPEIMC6UAK6KJMQSV5N7AP5VEVXIW`](https://stellar.expert/explorer/testnet/contract/CDFBRYZCIFR6AHKKOACI6VWMULCBPEIMC6UAK6KJMQSV5N7AP5VEVXIW). All addresses are in the [manifest](contracts/deployments/testnet.json) and in [architecture](docs/architecture.md#testnet-deployment).

## Repository layout

```text
backend/     NestJS API (read-only Keeper API), Keeper background worker, Testnet scripts
frontend/    Next.js investor app (/invest, /vault)
contracts/   Rust/Soroban workspace: index-vault, mock-pyth-lazer, mock-sodax, integration tests
docs/        SOW, weekly evidence, architecture, runbook, screenshots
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
pnpm --filter @unir/frontend dev                                # http://localhost:3003/invest
```

The first run needs local `backend/.env` and `frontend/.env` files with Testnet-only keys (never commit them); see [runbook §1](docs/runbook.md#1-prerequisites). `/vault` works with no backend and no wallet (falling back to `$100` mock prices when the API is unreachable). `/invest` needs a Testnet wallet with testnet USDC, and the Keeper tracker degrades gracefully when the API is down.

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

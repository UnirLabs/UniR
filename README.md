# UniR

UniR là một pnpm workspace monorepo gồm ứng dụng Next.js và API NestJS.

## Yêu cầu

- Node.js 24
- pnpm 12.16.1

## Cấu trúc

```text
backend/     NestJS API, worker và database integration
frontend/    Next.js investor application
packages/    Shared packages (khi có contract bindings/schema dùng chung)
contracts/   Rust/Soroban vault, SEP-41 shares và Mock Pyth (không phải pnpm package)
```

## Bắt đầu

```bash
pnpm install
pnpm dev
```

Frontend chạy ở `http://localhost:3001`, backend ở cổng `3000`.

Các lệnh thường dùng:

```bash
pnpm dev:backend
pnpm dev:frontend
pnpm build
pnpm typecheck
pnpm lint
pnpm test
```

Chạy Postgres và Redis local:

```bash
docker compose -f backend/docker-compose.yml up -d
```

## Week 1: Soroban vault và Mock Pyth

Đã triển khai deposit USDC qua SAC, mint shares SEP-41 theo NAV on-chain, redeem USDC và in-kind.
Mock Pyth giữ interface `verify_update` nhưng **bỏ kiểm tra chữ ký**: chỉ dùng Testnet, không dùng tiền thật.
Chưa có swap/keeper (week 2) hoặc investor UI (week 3).

Xem [runbook, accounting và bằng chứng Testnet](contracts/README.md).
Live smoke đã pass 283 assertions; contract IDs và tx links nằm trong
[manifest](contracts/deployments/testnet.json) và [report](contracts/deployments/testnet-smoke.json).

```bash
# Rust 1.91.1 + Stellar CLI 28.1.0
cd contracts
cargo test --workspace --locked
stellar contract build --locked
cargo test --workspace --features wasm-tests --locked
cargo clippy --workspace --all-targets --features wasm-tests --locked -- -D warnings
cargo fmt --all --check
```

Lệnh pnpm root chỉ kiểm tra các package TypeScript; CI có job contracts riêng.
Script deploy/smoke chạy trực tiếp Stellar Testnet, không cần Docker/Postgres/Redis.

## Dependency và workspace

Dùng filter khi thêm dependency cho một package:

```bash
pnpm --filter @unir/backend add <package>
pnpm --filter @unir/frontend add <package>
```

Dependency dùng chung nên khai báo qua `catalog` trong `pnpm-workspace.yaml`. Chưa tạo `packages/shared` cho tới khi có contract bindings hoặc schema thực sự dùng chung.

## Commit

Commit dùng Conventional Commits với scope bắt buộc: `backend`, `frontend`, `shared`, `contracts`, `repo`, `ci`, `deps`, hoặc `docs`.

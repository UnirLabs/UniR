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

## Dependency và workspace

Dùng filter khi thêm dependency cho một package:

```bash
pnpm --filter @unir/backend add <package>
pnpm --filter @unir/frontend add <package>
```

Dependency dùng chung nên khai báo qua `catalog` trong `pnpm-workspace.yaml`. Chưa tạo `packages/shared` cho tới khi có contract bindings hoặc schema thực sự dùng chung.

## Commit

Commit dùng Conventional Commits với scope bắt buộc: `backend`, `frontend`, `shared`, `contracts`, `repo`, `ci`, `deps`, hoặc `docs`.

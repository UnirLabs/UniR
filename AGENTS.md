# UniR repository guidance

## Layout

- `backend/`: NestJS API and background worker (`@unir/backend`)
- `frontend/`: Next.js investor application (`@unir/frontend`)
- `packages/*`: reusable TypeScript packages only after a real shared contract binding or schema exists
- `contracts/`: Soroban/Rust workspace when contracts are introduced; it is not a pnpm package

This repository uses pnpm 12.16.1, Node.js 24, and one root `pnpm-lock.yaml`. Do not add Turbo or Nx.

## Dependencies

Run package commands from the root and target a package explicitly:

```bash
pnpm --filter @unir/backend add <package>
pnpm --filter @unir/frontend add <package>
```

Use a `catalog:` entry in `pnpm-workspace.yaml` for versions shared by multiple workspace projects. Keep package-specific dependencies in the package that owns them. Never create `packages/shared` just for speculative utilities; wait for contract bindings or API schemas that both apps consume.

## Verification

Before reporting a package change, run the smallest relevant checks:

```bash
pnpm --filter @unir/backend typecheck
pnpm --filter @unir/backend lint:ci
pnpm --filter @unir/backend test
pnpm --filter @unir/frontend typecheck
pnpm --filter @unir/frontend lint:ci
pnpm --filter @unir/frontend build
```

Root commands run the workspace checks: `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm build`.

## Commits

Use Conventional Commits with one of these required scopes:

`backend`, `frontend`, `shared`, `contracts`, `repo`, `ci`, `deps`, `docs`

Examples: `feat(backend): add health endpoint`, `chore(repo): consolidate workspace tooling`.

## Root-owned files

The root orchestrator owns workspace configuration, the root lockfile, CI, Husky, commitlint, root scripts, and shared catalogs. Package workers must not edit these files or run a root-wide dependency operation unless the task explicitly asks for it. Package workers may use `pnpm --filter <package> add` for package-local dependencies and must report any cross-package need.

Do not commit environment files, generated build output, `node_modules`, or local `.unipi` state.

---
root: true
targets: ['*']
description: 'Project-specific overview and non-obvious rules'
globs: ['**/*']
---

## Essentials

- NestJS + TypeScript, modular monolith.
- PostgreSQL with TypeORM; entities extend `AbstractEntity`.
- Package manager: **pnpm** (avoid npm/yarn).
- Path aliases: `@/api/*`, `@/common/*`, `@/config/*`, `@/database/*`, etc.
- Status/type columns are **int** backed by numeric enums (e.g., `UserStatus = 1,2,3`).
- Use **Context7 MCP** to retrieve up-to-date documentation and code examples for libraries when needed.

## Commands

- Install deps: `pnpm i` (run after adding packages to `package.json`).
- Type-check/build: `pnpm build --type-check`.
- Migrations: `pnpm migration:generate src/database/migrations/name-of-migration`; apply with `pnpm migration:up`; revert with `pnpm migration:down`. **Important**: Always use this command to generate migrations, do not generate migrations manually.
- Seeding: `pnpm seed:create`, `pnpm seed:run`.
- After changing code (e.g., .ts files), run `pnpm build --type-check` (typecheck) and `pnpm lint`.

## Scripts

- Run scripts with `pnpm env-cmd ts-node src/scripts/<path>`.
- Parse CLI args before creating the Nest app.
- Use `NestFactory.create(SomeModule, { logger: getScriptLogLevel() })` for Nest-based scripts under `src/scripts/`.
- Read script log levels from `APP_LOG_LEVEL` via `src/scripts/script-utils.ts`. Supported levels follow Nest order: `error`, `warn`, `log`, `debug`, `verbose`.
- Do not call `app.init()` in scripts created with `NestFactory.create(...)`.
- Single required argument: use positional args, for example `pnpm env-cmd ts-node src/scripts/helpers/generate-jwt.ts <uuid>`.
- Multiple arguments or optional named arguments: use space-separated kebab-case flags, for example `--created-since <iso-date>`. Do not use `--flag=value`.
- Do not call `process.exit()`. Set `process.exitCode` on failure paths and always close the app in `finally` with `await app.close()`.

## Architecture & structure

- Feature modules live under `src/api/*` (controllers, services, DTOs, entities).
- Shared/global pieces: `src/common`, `src/shared`, `src/constants`, `src/utils`.
- Generated code belongs in `src/generated/` — do not edit manually.
- Keep business logic in services; controllers stay thin; DTOs handle validation/transform (class-validator/transformer).

## Code style deviations to remember

- Import order: polyfills → node builtins → externals → internal alias → parent → sibling; alphabetize within groups; use `import type` for type-only imports.
- Two-space indent, single quotes, semicolons (ESLint/Prettier enforced).
- Prefer `type` for unions/intersections; `interface` for extends/implements.
- Use path aliases instead of deep relative imports.

## Repository etiquette

- Work on feature branches; keep `main` clean.
- Conventional Commits required (e.g., `feat(scope): subject`).
- Avoid force pushes; keep commits scoped and reviewable.

## Environment & setup quirks

- Copy `.env` from `.env.example`; use `@nestjs/config` with typed configs.
- Ensure Postgres is running before migrations/tests.
- Run migrations after entity/schema changes; rerun seeds if data fixtures are needed.

## Common gotchas

- Use numeric enums for DB statuses (do not switch to strings).
- Keep `src/generated/` untouched; regenerate instead of editing.
- Validate all inputs on DTOs; rely on guards for authZ/authN, not controller logic.
- Prefer pagination DTOs in `src/common/dto/`; avoid ad-hoc pagination shapes.
- For `GET` list endpoints, default to **offset pagination** unless explicitly requested otherwise:
  - Request DTO extends `PageOptionsDto` (`src/common/dto/offset-pagination/page-options.dto.ts`).
  - Controller accepts `@Query() reqDto`, and returns `OffsetPaginatedDto<ResDto>`.
  - Service uses `paginate(queryBuilder, reqDto, { skipCount: false, takeAll: false })` and returns `new OffsetPaginatedDto(data, pagination)`.
  - Do not return raw arrays for list endpoints unless explicitly requested.
- When defining DTO fields, use the shared decorators in `@/decorators/field.decorators` where possible.
- When defining query parameter DTO fields (e.g., for booleans, enums, numbers, or arrays), remember to use the appropriate transform decorators from `src/decorators/transform.decorators.ts` (e.g., `@ToBoolean()`, `@ToNumber()`, `@ToArray()`, `@ToNumberArray()`, etc.).

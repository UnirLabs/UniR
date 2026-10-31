<h1 align="center">
  NestJS Starter Boilerplate (v2)
</h1>

<p align="center">A robust <a href="http://nodejs.org" target="_blank">NestJS</a> modular monolith boilerplate tailored for modern backend development.</p>

<p align="center">
  <img src="https://raw.githubusercontent.com/nestjs/docs.nestjs.com/refs/heads/master/src/assets/logo-small.svg" height="80" alt="Nest logo" />
  <img src="https://avatars.githubusercontent.com/u/20165699" height="80" alt="TypeORM logo" />
  <img src="https://www.postgresql.org/media/img/about/press/elephant.png" height="80" alt="PostgreSQL logo" />
</p>

## Description

This template provides a production-ready foundation with NestJS, TypeScript, PostgreSQL, and TypeORM. It embraces a modular monolith architecture, ensuring consistency, high performance, and ease of scalability.

## Architecture & Structure

- **Modular Monolith**: Feature modules belong in `src/api/*` (combining controllers, services, DTOs, and entities).
- **Shared Code**: Global and reusable components are located in `src/common`, `src/shared`, `src/constants`, and `src/utils`.
- **Database**: Powered by PostgreSQL and TypeORM. All entities extend `AbstractEntity`.
- **Generated Code**: Anything inside `src/generated/` is auto-generated—do not edit manually. Ensure regeneration when changes are needed.
- **Path Aliases**: Pre-configured path aliases like `@/api/*`, `@/common/*`, `@/config/*`, and `@/database/*` are used instead of deep relative imports.

## Getting Started

### Prerequisites

- Node.js 24
- **pnpm 12.16.1** (Required package manager. Do not use npm or yarn)
- PostgreSQL running locally or via Docker

### Installation

```bash
# Clone the repository
git clone <repository-url>

# Create environment variables file
cp backend/.env.example backend/.env

# Install the workspace from the repository root
pnpm install
```

### Running the App

```bash
# development watch mode
pnpm --filter @unir/backend start:dev

# production mode
pnpm --filter @unir/backend start:prod
```

## Stellar wallet authentication

Authentication uses the Stellar SEP-10 challenge transaction flow. The frontend connects a Stellar wallet with Stellar Wallets Kit, signs a short-lived challenge, and sends the signed XDR to this API. The account identity is the wallet's `G...` address.

Configure these variables in `.env`:

```env
AUTH_STELLAR_SIGNING_SECRET=S...
STELLAR_NETWORK_PASSPHRASE=Test SDF Network ; September 2015
AUTH_STELLAR_HOME_DOMAIN=localhost:3001
AUTH_STELLAR_WEB_AUTH_DOMAIN=localhost:3000
AUTH_STELLAR_CHALLENGE_TIMEOUT=300
```

`STELLAR_NETWORK_PASSPHRASE` is shared by authentication and the Stellar service; configure it once under the `STELLAR_*` settings below.

Public endpoints:

- `POST /v1/auth/stellar/challenge` with `{ "address": "G..." }`
- `POST /v1/auth/stellar/login` with `{ "transaction": "<signed XDR>" }`

The server stores challenge nonces in Redis and consumes each challenge once to prevent replay.

## Stellar core and testnet USDC

The shared Stellar module is available to both the API and background applications. Configure it in `.env`:

```env
STELLAR_NETWORK=TESTNET
STELLAR_NETWORK_PASSPHRASE=Test SDF Network ; September 2015
STELLAR_RPC_URL=https://soroban-testnet.stellar.org
STELLAR_FRIENDBOT_URL=https://friendbot.stellar.org
STELLAR_EXPLORER_URL=https://stellar.expert/explorer/testnet
STELLAR_USDC_CODE=USDC
STELLAR_USDC_ISSUER=GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5
STELLAR_USDC_CONTRACT_ID=CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA
```

The default asset is Circle's Stellar testnet USDC with 7 decimals. Use the [Circle faucet](https://faucet.circle.com/) after adding the USDC trustline. The Stellar API exposes account readiness, trustline XDR creation, signed transaction submission, Friendbot funding, and Stellar Expert links under `/v1/stellar`.

Reusable backend services:

```ts
import { StellarService } from '@/libs/stellar/stellar.service';
import { StellarAccountService } from '@/api/stellar/stellar-account.service';

// StellarService exposes rpc, networkPassphrase, usdcAsset, usdcContractId,
// and explorerUrl.tx/account/contract helpers.
const status = await stellarAccountService.getAccountStatus(walletAddress);
await stellarAccountService.assertCanReceiveUsdc(payoutWalletAddress);
```

Use `StellarService` for shared network/asset configuration and `StellarAccountService` for wallet readiness checks; keep feature-specific payment or vault logic in its own API module.

## Database Management

Always make sure PostgreSQL is running and credentials in `.env` are correct before executing migrations or tests.

### Migrations

**Important:** Do not generate migrations manually. Always use the CLI command provided.

- **Generate Migration:**
  ```bash
  pnpm --filter @unir/backend migration:generate src/database/migrations/name-of-migration
  ```
- **Run/Apply Migrations:**
  ```bash
  pnpm --filter @unir/backend migration:up
  ```
- **Revert Migration:**
  ```bash
  pnpm --filter @unir/backend migration:down
  ```

### Seeding

- **Create Seed:** `pnpm --filter @unir/backend seed:create`
- **Run Seeds:** `pnpm --filter @unir/backend seed:run`

## Development Workflow

- **Build & Type-Check:** From the repository root, run `pnpm --filter @unir/backend build` and `pnpm --filter @unir/backend typecheck` after modifying `.ts` files or adding packages.
- **Linting & Formatting:**
  - The project enforces two-space indent, single quotes, and semicolons via Prettier and ESLint.
  - Run `pnpm --filter @unir/backend lint:ci` after making code changes.
  - Import order is enforced: polyfills → node builtins → externals → internal alias → parent → sibling.

## Core Guidelines & Quirks

- **DTOs & Validation:** Always validate inputs using DTOs with `class-validator` & `class-transformer`. Use shared decorators in `@/decorators/field.decorators` where possible.
- **Controllers & Services:** Keep controllers thin. All core business logic belongs in services. Rely on guards for AuthN/AuthZ instead of doing it in controllers.
- **Enums:** Status and type columns are **int** backed by numeric enums (e.g., `UserStatus = 1, 2, 3`). Please do not switch to strings.
- **Pagination:** For `GET` list endpoints, always default to **offset pagination** unless specified otherwise. Apply `PageOptionsDto` for requests and wrap results with `OffsetPaginatedDto`.

## Repository Etiquette

- Use **Conventional Commits** for commit messages (e.g., `feat(auth): add login endpoint`).
- Work on scoped feature branches to keep `main` clean.
- Avoid force pushes. Keep commits atomic and reviewable.

## Built-in Features

- [x] Fastify support
- [x] Database Configuration (TypeORM + PostgreSQL)
- [x] Migrations & Seeding (Typeorm Extension)
- [x] Environment & Config Parsing (`@nestjs/config`)
- [x] Stellar SEP-10 wallet authentication
- [x] Authentication sessions with JWT access and refresh tokens
- [x] Pagination (Offset & Cursor)
- [x] i18n Translations (`nestjs-i18n`)
- [x] Swagger Integration
- [x] E2E and Unit Tests
- [x] CI (GitHub Actions)

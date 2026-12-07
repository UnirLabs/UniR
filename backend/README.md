# UniR backend

NestJS API and background worker for the UniR Stellar Testnet index vault ([architecture](../docs/architecture.md), [runbook](../docs/runbook.md); milestones in [docs](../docs/README.md)). **Testnet only; no real funds.** Mock Pyth and Mock SODAX are test fixtures, not production price feeds or liquidity.

- **API**: SEP-10 wallet authentication, JWT sessions, user/profile and admin CRUD, Stellar account onboarding, health checks, and public read-only routes: **keeper tracking**, **vault NAV history and activity**, **investor portfolio** and **mock oracle prices**. It never loads the keeper signer or dispatches swaps.
- **Worker**: monitors vault events and dispatches basket swap intents through Mock SODAX (`KEEPER_MODE=execute`), or only ingests events (`KEEPER_MODE=observe`). Also samples vault NAV/share history (`NAV_HISTORY_ENABLED`). Both are disabled by default; the worker runs separately from the API.
- **Contract scripts**: standalone deployment, upgrade and smoke-test tools under `src/scripts/contracts/`.

## Setup and running

Requires Node.js 24, pnpm 12.16.1, PostgreSQL and Redis. Run commands from the repository root:

```sh
pnpm install
# Only if backend/.env does not already exist:
cp backend/.env.example backend/.env
```

Configure the database, Redis and auth settings in `backend/.env` before starting services. Use your own testnet auth signing key and JWT secrets; never commit local env files or keys. Keep `DATABASE_SYNCHRONIZE=false` and `KEEPER_ENABLED=false` for initial setup. No S3 configuration is required.

```sh
docker compose --env-file backend/.env -f backend/docker-compose.yml up -d
pnpm --filter @unir/backend migration:up
pnpm --filter @unir/backend start:dev
```

The API defaults to `http://localhost:3000`, with Swagger at `/api-docs` in development and health at `/health`. Health checks require the database (and the local Swagger endpoint in development). For a built API, run `pnpm --filter @unir/backend build` then `pnpm --filter @unir/backend start:prod`.

The init migration now creates only user/session tables; the keeper migration creates its read/dispatch state. Databases that already ran the older init migration retain their unused `post` table and foreign key. This cleanup does not drop existing data or alter migration history in those databases; do not roll back that old schema expecting the edited init migration to clean it up.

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

Friendbot supplies testnet XLM, not USDC. Use `StellarService` (`src/libs/stellar/`) for shared network/asset configuration and `StellarAccountService` (`src/api/stellar/`) for wallet readiness checks.

## Keeper and contract operations

- [Public keeper API](src/api/keeper/README.md): `GET /v1/keeper/status`, `/v1/keeper/intents` and intent details. Status describes read-model readiness, not worker liveness.
- [Worker configuration and recovery](src/background/keeper/README.md): after migrations, configure a matching v2 testnet manifest and a distinct keeper signer, then explicitly enable `KEEPER_ENABLED` and run `pnpm --filter @unir/backend start:bg:dev`. Enabling the worker can submit testnet transactions; it is not needed to serve the API.
- [Vault read API](src/api/vault/README.md) (`/v1/vault/nav-history`, `/v1/vault/activity`, NAV sampler and `nav:backfill`) and [portfolio read API](src/api/portfolio/README.md) (`/v1/portfolio/:address`).
- [Contract scripts and safety rules](src/scripts/contracts/README.md): deployment/upgrade and the vault-only smoke run without a database; the Keeper smokes require PostgreSQL, Redis and the actual keeper.
- [Operator runbook](../docs/runbook.md), [contract documentation](../contracts/README.md) and the archived [SOW 1 evidence](../docs/sow-1/README.md).

Do not auto-resubmit unresolved transactions or delete journals in `backend/.contracts-testnet/`. Repeat deployment requires explicit `--fresh`; follow the script runbook before any live action.

## Verification

```sh
pnpm --filter @unir/backend typecheck
pnpm --filter @unir/backend lint:ci
pnpm --filter @unir/backend test
pnpm --filter @unir/backend build
```

The unit suite uses mocks for external services; live testnet smoke tests are separate, explicitly approved operations. The obsolete Home-route e2e test has been removed; `test:e2e` currently has no test cases.

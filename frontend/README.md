# UniR frontend

English investor demo for the Week 1 Soroban vault and Mock Pyth work. **Stellar Testnet only. No real funds.** Mock prices and mock stocks are not market quotes or Robinhood/SODAX assets. The contracts are not audited.

## Run

Use Node.js 24 and the root pnpm workspace (12.16.1). After the workspace dependencies are installed, create a local frontend/.env (do not commit it):

```dotenv
NEXT_PUBLIC_SITE_URL=http://localhost:3001
NEXT_PUBLIC_API_URL=http://localhost:3000
NEXT_PUBLIC_STELLAR_NETWORK=TESTNET
NEXT_PUBLIC_STELLAR_RPC_URL=https://soroban-testnet.stellar.org
```

From the repository root:

```sh
pnpm --filter @unir/frontend dev
pnpm --filter @unir/frontend typecheck
pnpm --filter @unir/frontend lint:ci
pnpm --filter @unir/frontend build
pnpm --filter @unir/frontend knip
pnpm --filter @unir/frontend test
```

## Pages

- / — UniR overview and milestone scope.
- /vault — public, read-only contract config, constituents, NAV simulation and historical smoke-test evidence. No login or NestJS server required.
- /sign-in — Stellar Wallets Kit / Freighter SEP-10 sign-in; requires the backend and its configured services (see ../backend/README.md).
- /dashboard/me and /dashboard/wallet — available to every authenticated wallet; account status, Friendbot XLM funding and USDC trustline setup remain unchanged. Friendbot does not supply USDC.

## Demo walkthrough (under five minutes)

1. Open / and explain Week 1 contracts versus upcoming Week 2 execution / Week 3 investor transactions.
2. Open /vault without signing in. Show the testnet/mock warning, contract links, configured 25% target weights and actual custody balances.
3. Refresh NAV: the browser builds a zero-signature Mock Pyth Lazer payload ($100 per constituent, exponent −5), then simulates nav() on Soroban RPC. Nothing is signed or submitted. NAV reflects current holdings valued at **fabricated prices**, not live market prices.
4. Explain that target allocations are not current holdings; Week 1 does not swap. A previously emptied vault retains virtual-share dust and need not return to $1/share. A zero real supply does not indicate an investable quote.
5. Show the dated evidence table: deposit → seed mock holdings → NAV-priced deposit → USDC redeem → in-kind redeem. Evidence is historical, not the current live state. Negative checks were simulations, not submitted transactions.
6. Optionally start the backend, sign in with a testnet wallet, visit Overview / Wallet, then /vault to see that wallet’s uIDX balance. Rejecting wallet access or signing should leave the public demo usable.

The cleanup namespaces browser sessions under `unir.auth-session`; previously signed-in demo users should sign in again.

## Data and recovery

- Public addresses and feed metadata in src/config/contracts.config.ts are copied from ../contracts/deployments/testnet.json. Update this file and the dated evidence together after a deliberate new deployment; never silently substitute a vault.
- Evidence originates in ../contracts/deployments/testnet-smoke.json and ../contracts/README.md. The demo displays recorded results; it does not rerun tests or smoke transactions.
- RPC must report the exact Testnet passphrase, and config must match the expected mock oracle / USDC. A PUBLIC configuration disables live reads. Historical proof links always use Testnet.
- If RPC is unavailable or the deployment has expired/reset, show an error or explicitly stale data and keep historical evidence available. There is no fallback fake NAV and no automatic restoration or redeployment.
- See ../contracts/README.md and ../backend/src/scripts/contracts/README.md for operator recovery. Never delete journals or auto-resubmit unresolved transactions.

## Scope

No deposit/redeem UI, keeper, SODAX swaps, rebalancing, real price feeds or mainnet support is implemented by this demo. The public view only simulates config(), constituents(), nav() and optionally balance(address).

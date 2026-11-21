# UniR frontend

English investor app for the UniR Soroban index vault (SOW weeks 1–4; see the [week-4 handover](../docs/week4-handover.md)). **Stellar Testnet only. No real funds.** Mock prices and mock stocks are not market quotes or Robinhood/SODAX assets. The contracts are not audited.

## Run

Use Node.js 24 and the root pnpm workspace (12.16.1). After the workspace dependencies are installed, create a local frontend/.env (do not commit it):

```dotenv
NEXT_PUBLIC_SITE_URL=http://localhost:3003
NEXT_PUBLIC_API_URL=http://localhost:3002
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
- /invest — public 1-click investor app (week 3): connect Varial (formerly Freighter) or another kit wallet directly, live NAV (15 s), basket actual vs target, deposit modal with the minted-share confirmation from the contract return value, USDC/in-kind redemption, Keeper swap tracking via `GET /v1/keeper/intents?triggerTx=` and per-browser recent activity. Signs and submits through Soroban RPC only after explicit wallet approval; fees of 2–10 XLM need an in-modal confirmation and above 10 XLM are refused. See ../docs/week3-investor-app.md.
- /vault — public, read-only contract config, constituents, NAV simulation and historical smoke-test evidence. No login or NestJS server required.
- /sign-in — Stellar Wallets Kit / Freighter SEP-10 sign-in; requires the backend and its configured services (see ../backend/README.md).
- /dashboard/me and /dashboard/wallet — available to every authenticated wallet; account status, Friendbot XLM funding and USDC trustline setup remain unchanged. Friendbot does not supply USDC.

## Demo walkthrough (under five minutes)

Loom script for the full flow. Start the stack as described in the [runbook](../docs/runbook.md#2-start-the-stack). Use a Testnet wallet funded with testnet USDC and keep [Stellar Expert](https://stellar.expert/explorer/testnet) open in a second tab.

1. **/ (0:00–0:30).** The problem: single tokenized stocks still leave the investor to pick and allocate. UniR offers one index token with an equal-weight basket. Point out the Testnet/mock badge.
2. **/vault (0:30–1:15).** No wallet is needed here. Show the contract IDs (vault, oracle, USDC SAC), the 25% target weights and the live NAV. NAV is recomputed by simulating `nav()` with a fresh mock Pyth payload from actual custody balances; it uses **fabricated $100 prices**.
3. **/invest → Connect wallet (1:15–1:45).** Connect Varial (formerly Freighter). Show the XLM, USDC trustline and balance checks, then the basket table with actual vs target weights (10% USDC reserve, 4 × 22.5%).
4. **Deposit (1:45–2:45).** Open _Deposit USDC_ and enter 2. Show the simulated quote, the 0.5% minimum and the fee estimate, then approve in the wallet. The confirmation shows the **minted uIDX taken from the contract return value** and an explorer link. The Keeper tracker moves from _indexing_ to _executing (n/4)_ to _Basket rebalanced (4/4)_. Open one BUY leg on Stellar Expert: the source is the Keeper and the method is `execute_swap`.
5. **Redeem (2:45–3:45).** Use _Max via USDC_ (bounded by idle liquidity) and show the quote. Briefly show the _In kind_ tab with its payout preview, and explain the fallback when idle USDC is insufficient.
6. **Proof (3:45–4:45).** Open [docs/week4-handover.md](../docs/week4-handover.md): the final smoke (250 assertions, 4 BUY + 4 SELL Keeper legs, in-kind exit) with Stellar Expert links, the deployed addresses and the test report.

Explain that negative cases (slippage, insufficient liquidity) were simulation-only and were never submitted. Rejecting the wallet prompt leaves the page usable.

The cleanup namespaces browser sessions under `unir.auth-session`; previously signed-in demo users should sign in again.

## Data and recovery

- Public addresses and feed metadata in src/config/contracts.config.ts are copied from ../contracts/deployments/testnet.json. Update this file and the dated evidence together after a deliberate new deployment; never silently substitute a vault.
- Evidence originates in ../contracts/deployments/testnet-smoke.json and ../contracts/README.md. The demo displays recorded results; it does not rerun tests or smoke transactions.
- RPC must report the exact Testnet passphrase, and config must match the expected mock oracle / USDC. A PUBLIC configuration disables live reads. Historical proof links always use Testnet.
- If RPC is unavailable or the deployment has expired/reset, show an error or explicitly stale data and keep historical evidence available. There is no fallback fake NAV and no automatic restoration or redeployment.
- See ../contracts/README.md and ../backend/src/scripts/contracts/README.md for operator recovery. Never delete journals or auto-resubmit unresolved transactions.

## Scope

No real price feeds or mainnet support. /vault only simulates config(), constituents(), nav() and optionally balance(address). Transactions live exclusively in src/features/invest; the Keeper API is read-only and optional (the tracker degrades when it is down).

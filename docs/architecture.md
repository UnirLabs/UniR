# UniR architecture

> **TESTNET MOCK ONLY.** Unsigned Mock Pyth payloads (anchored to delayed Yahoo Finance quotes, with a $100 fallback), issuer-controlled stock tokens and atomic Mock SODAX fills. Not audited; do not use real funds.

UniR packages a basket of tokenized equities (AAPL, NVDA, TSLA, SPY, equal weight) into one SEP-41 index token, **uIDX**, on Stellar Soroban. The flow is: 1-click USDC deposit → on-chain NAV pricing → instant uIDX mint → Keeper buys the basket → burn to redeem. The system has four layers plus an off-chain read model:

| Layer                  | Component                                                                                                                                                                          | Code                                                                                                                                                                                        |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tokenization (Soroban) | `IndexVault`: USDC deposits through the SAC, uIDX share accounting (OpenZeppelin SEP-41), instant mint/burn, USDC and in-kind redemption, Keeper-only `execute_swap`               | [`contracts/index-vault`](../contracts/index-vault)                                                                                                                                         |
| Valuation              | `MockPythLazer`: the Pyth Lazer Stellar consumer interface (`verify_update`). The vault parses the payload with the official SDK and computes NAV from **actual custody**          | [`contracts/mock-pyth-lazer`](../contracts/mock-pyth-lazer)                                                                                                                                 |
| Execution              | `MockSodax`: a SODAX Asset Manager–style atomic inventory swap. The vault adapter verifies the custody deltas. A NestJS Keeper worker plans, signs and reconciles the swap intents | [`contracts/mock-sodax`](../contracts/mock-sodax), [`backend/src/background/keeper`](../backend/src/background/keeper)                                                                      |
| Validation & UX        | Next.js investor app: `/vault` (NAV chart, holdings, activity, deposit/redeem panel) and `/portfolio` (position, PnL). Stellar Wallets Kit / Varial, Soroban RPC                   | [`frontend/src/features/vault`](../frontend/src/features/vault), [`frontend/src/features/invest`](../frontend/src/features/invest)                                                          |
| Read model & prices    | Read-only NestJS APIs: Keeper tracking, vault NAV history and activity, investor portfolio, mock oracle prices. A NAV sampler and the Keeper's event ingestion fill Postgres       | [`backend/src/api`](../backend/src/api), [`backend/src/background/nav-history`](../backend/src/background/nav-history), [`backend/src/libs/market-price`](../backend/src/libs/market-price) |

## Components

```mermaid
flowchart LR
  subgraph Browser["Investor browser (Next.js :3003)"]
    UI["/vault · /portfolio"]
    W["Wallet (Varial / Freighter, Albedo, xBull…)"]
  end
  subgraph Soroban["Stellar Testnet (Soroban)"]
    V["IndexVault + uIDX (SEP-41)<br/>CDFBRYZ…VXIW"]
    O["MockPythLazer<br/>CAHNIYO…UR6P"]
    AM["MockSodax (Asset Manager)<br/>CA57ZHJ…KL5J"]
    U["USDC SAC"]
    S["AAPL / NVDA / TSLA / SPY SACs"]
  end
  subgraph Backend["NestJS (Postgres + Redis)"]
    K["Keeper worker<br/>(execute: signer GDUP7CG…2AFZ<br/>observe: ingest only)"]
    NS["NAV sampler<br/>(simulate nav, no signer)"]
    MP["Market prices<br/>(Yahoo, cached; $100 fallback)"]
    API["Read-only API :3002<br/>/v1/keeper/* · /v1/vault/*<br/>/v1/portfolio/:address · /v1/oracle/prices"]
    DB[("keeper_cursor · vault_event · swap_intent · nav_snapshot")]
  end
  Y["Yahoo Finance (delayed quotes)"]
  UI -- "simulate / prepare" --> V
  W -- "sign deposit / redeem" --> V
  V -- "verify_update(payload)" --> O
  V -- "transfer" --> U
  V -- "transfer" --> S
  K -- "getEvents (deposit/redeem)" --> V
  K -- "execute_swap (keeper auth)" --> V
  V -- "swap" --> AM
  NS -- "simulate nav()" --> V
  Y --> MP
  MP --> K
  MP --> NS
  MP --> API
  K --> DB
  NS --> DB
  API --> DB
  UI -- "GET prices, nav-history, activity,<br/>portfolio, intents?triggerTx=" --> API
```

- The vault and the share token live at **one address**. Shares are minted only by `deposit` and burned by `redeem` / `redeem_in_kind`.
- NAV in USDC stroops is `cash + Σ floor(balance_i × price_i × 10^(7 + exp_i − decimals_i))`. Shares are priced with one virtual share: `floor((A+1)·10^7/(S+1))`.
- The Keeper keeps a **10% USDC reserve**. A deposit above reserve + minimum leg triggers BUY legs toward the 25% weights. Cash below 50% of the reserve triggers SELL legs that refill it. Slippage is capped at 1% on-chain, and every intent ID is a stable SHA-256 of its trigger, so replays are rejected on-chain.
- The read APIs hold no signer and never call Soroban RPC; they read Postgres (the oracle route returns the cached market quotes). The worker persists each hash **before** sending and never resends an unknown outcome.
- **Prices.** `MOCK_PRICE_SOURCE=yahoo` (default) fetches delayed AAPL/NVDA/TSLA/SPY quotes, caches them (`MOCK_PRICE_TTL_MS`) and falls back to the last-known quote or $100. `fixed` uses $100 for deterministic smokes. The browser builds its Mock Pyth payload from `GET /v1/oracle/prices` (or $100 when the API is unreachable); the Keeper and the NAV sampler use the same service. The quotes are not signed: Mock Pyth accepts any price.
- **Keeper modes.** `KEEPER_MODE=execute` (default) ingests vault events, plans and signs swaps. `KEEPER_MODE=observe` only ingests deposit/redeem/swap events for the activity and portfolio APIs; it never loads the Keeper key. Use it for a local database while the hosted Keeper signs. Never run two `execute` Keepers on one key.
- **NAV history.** With `NAV_HISTORY_ENABLED=true` the background process simulates `nav()` every `NAV_HISTORY_INTERVAL_MS` (default 10 min) and stores LIVE `nav_snapshot` rows, skipping ticks priced with fallback, fixed or stale quotes. `nav:backfill` writes a BACKFILL series from the deployment date. `/v1/vault/nav-history` serves both as one series. See the [vault API](../backend/src/api/vault/README.md).
- **Portfolio.** `/v1/portfolio/:address` rebuilds an investor's shares, cost basis and realized PnL from indexed `vault_event` rows (average cost). See the [portfolio API](../backend/src/api/portfolio/README.md).

## End-to-end sequence

```mermaid
sequenceDiagram
  autonumber
  actor I as Investor
  participant UI as Next.js /vault
  participant V as IndexVault (uIDX)
  participant O as MockPythLazer
  participant K as Keeper worker
  participant AM as MockSodax
  participant API as Keeper API
  I->>UI: Deposit 2 USDC
  UI->>V: simulate deposit (fresh mock price payload)
  V-->>UI: quote; min_shares = quote − 0.5%
  I->>V: sign + send deposit(from, 2 USDC, min_shares, payload)
  V->>O: verify_update(payload)
  V->>V: NAV before transfer, pull USDC, mint uIDX
  V-->>I: minted shares (return value)
  K->>V: getEvents → deposit event (persisted with cursor)
  K->>K: plan 4 BUY legs (stable intent IDs, hash journaled before send)
  loop each constituent
    K->>V: execute_swap(intent, USDC→stock, min_out, payload)
    V->>AM: swap; vault verifies exact custody delta + receipt
  end
  UI->>API: GET /v1/keeper/intents?triggerTx=<deposit>
  API-->>UI: 4/4 CONFIRMED → "Basket rebalanced"
  I->>V: redeem(shares, min_usdc) — paid from idle USDC
  K->>V: cash < 50% of reserve → 4 SELL legs refill the reserve
  I->>V: redeem_in_kind(shares) — pro-rata USDC + stocks, no oracle needed
```

## Testnet deployment

The deployment manifest is [`contracts/deployments/testnet.json`](../contracts/deployments/testnet.json), v2 with the v1 manifest embedded under `history`. The v1 deployment ([SOW 1, week 1](sow-1/week1-vault-oracle.md)) was upgraded to v2 **in place** ([SOW 1, week 2](sow-1/week2-sodax-keeper.md)), keeping its address and state. A clean `stellar contract build --locked` on 2026-11-21 reproduces all three on-chain WASM hashes byte for byte. The backend Keeper and scripts read this manifest; the frontend keeps a copy in `frontend/src/config/contracts.config.ts`.

| Contract / account   | Address                                                                                                                                                               | WASM SHA-256 / role                            |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| IndexVault / uIDX    | [CDFBRYZCIFR6AHKKOACI6VWMULCBPEIMC6UAK6KJMQSV5N7AP5VEVXIW](https://stellar.expert/explorer/testnet/contract/CDFBRYZCIFR6AHKKOACI6VWMULCBPEIMC6UAK6KJMQSV5N7AP5VEVXIW) | `8632e2aa…852749`                              |
| MockPythLazer        | [CAHNIYOFQT7XM6IJTFJ4S5USMOWZNZW2C6G7PT4B7BPXGF7OJ6EAUR6P](https://stellar.expert/explorer/testnet/contract/CAHNIYOFQT7XM6IJTFJ4S5USMOWZNZW2C6G7PT4B7BPXGF7OJ6EAUR6P) | `ffa7a712…dea53b`                              |
| MockSodax            | [CA57ZHJABUDXMJHZOHLTP5E4HJM4ZXRORWYNHJWP5AEMJYEWHDQLKL5J](https://stellar.expert/explorer/testnet/contract/CA57ZHJABUDXMJHZOHLTP5E4HJM4ZXRORWYNHJWP5AEMJYEWHDQLKL5J) | `21fd332a…3ecb90`                              |
| USDC SAC (testnet)   | [CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA](https://stellar.expert/explorer/testnet/contract/CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA) | Circle testnet USDC                            |
| AAPL SAC             | [CDWRNMT73UJQTOAKELN5EK5QDB2YJVQHEBA4IIW6YPA4AOGWRC2Z5G2N](https://stellar.expert/explorer/testnet/contract/CDWRNMT73UJQTOAKELN5EK5QDB2YJVQHEBA4IIW6YPA4AOGWRC2Z5G2N) | Mock stock, 25%                                |
| NVDA SAC             | [CCKYXWPZ6P6IDYMGET2RBZMOLIQC7C76KU3JV7JMOWSPP4CYY4RFFLJS](https://stellar.expert/explorer/testnet/contract/CCKYXWPZ6P6IDYMGET2RBZMOLIQC7C76KU3JV7JMOWSPP4CYY4RFFLJS) | Mock stock, 25%                                |
| TSLA SAC             | [CCJIXJ7ZU7WZ2OTOQIIIEEGARGRKCLZHHFIEYFQZ3ZMXGTZSL3TQHALI](https://stellar.expert/explorer/testnet/contract/CCJIXJ7ZU7WZ2OTOQIIIEEGARGRKCLZHHFIEYFQZ3ZMXGTZSL3TQHALI) | Mock stock, 25%                                |
| SPY SAC              | [CC7SC7CCDZVKPEZFTZ6R2BFPYZ7X7OR7WQSQ3PC4NEZ7RD4DDRS2IP4H](https://stellar.expert/explorer/testnet/contract/CC7SC7CCDZVKPEZFTZ6R2BFPYZ7X7OR7WQSQ3PC4NEZ7RD4DDRS2IP4H) | Mock stock, 25%                                |
| Admin / stock issuer | [GAM6UMIDEHSUTJCBWOK5M6YDDTFTPA5IALVIOQDPON7CNPEHDLFXPBFQ](https://stellar.expert/explorer/testnet/account/GAM6UMIDEHSUTJCBWOK5M6YDDTFTPA5IALVIOQDPON7CNPEHDLFXPBFQ)  | Pause/upgrade admin; issues mock stocks        |
| Keeper               | [GDUP7CGETI5P6DHWHCYFJBA7RE57B66WTX3XFWM6XDLXBN3CZNVK2AFZ](https://stellar.expert/explorer/testnet/account/GDUP7CGETI5P6DHWHCYFJBA7RE57B66WTX3XFWM6XDLXBN3CZNVK2AFZ)  | The only signer allowed to call `execute_swap` |

Execution config, confirmed on-chain by every smoke: reserve **1000 bps**, max slippage **100 bps**, zero mock fee, execution start ledger **5551780**.

## Hosted deployment

A Testnet demo is hosted at [unir-stellar.vercel.app](https://unir-stellar.vercel.app/) (investor app). It uses the same contracts as above. The hosted Keeper is the only `execute` Keeper for the Keeper key; local stacks should use `KEEPER_MODE=observe` (see the [runbook](runbook.md#2-start-the-stack)).

## Trust and safety boundaries

- **Mocks:** Mock Pyth checks only the envelope and **not signatures**, so anyone can forge a price. The Yahoo anchoring only makes demo prices realistic; it adds no security. Mock SODAX fills atomically from pre-funded inventory, with no cross-chain settlement. Stocks are issuer-minted test assets, **not** Robinhood/SODAX tokens.
- **Trusted admin:** the admin can pause, change the oracle/max age/admin, and upgrade the WASM. There is no admin sweep of assets.
- **Virtual share:** all redemption paths reserve one virtual share. Residual dust is never swept, so a vault that has been emptied and reused does not return to $1/share. The live NAV/share is about 433 USDC because a dust-only vault was reused at a tiny supply. This is expected and does not lose value: every deposit and redemption is priced at the same NAV.
- **Fees:** scripts and the worker cap prepared fees at 1 XLM by default. Scripts accept an explicit TESTNET call override up to 10 XLM. The worker also accepts a keeper-only `KEEPER_TESTNET_MAX_SWAP_FEE_STROOPS` override up to 100 XLM per swap on exact TESTNET; it does not affect scripts or the UI. The UI asks the investor to confirm fees from 2 to 10 XLM and refuses anything higher.

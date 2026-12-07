# Week 1 — Soroban vault, SEP-41 shares and Mock Pyth

> **Archived — SOW 1 (26 Oct–24 Nov 2026), closed 2026-12-03.** This page is a frozen record. For current operations see the [runbook](../runbook.md) and the [contracts README](../../contracts/README.md).

This page collects the week-1 evidence that was previously spread across `contracts/README.md`, `backend/src/scripts/contracts/README.md` and `frontend/docs/week1-demo-verification.md`. The text is kept as it was recorded.

## Historical week-1 Testnet runbook

No Docker, Nest server, Postgres or Redis is needed for the historical week-1 standalone scripts below. The current week-2 smoke requires a migrated DB, Redis and the real Nest Keeper: use the linked [week-2 runbook](week2-sodax-keeper.md). Do not use `--fresh` to upgrade the existing vault.

Configure **testnet-only** keys locally in `backend/.env` (never commit them):

```dotenv
UNIR_ADMIN_SECRET_KEY=
UNIR_INVESTOR_SECRET_KEY=
```

Also retain `STELLAR_NETWORK=TESTNET`, exact Testnet passphrase, RPC, USDC code/issuer/SAC values from `backend/.env.example`. Admin needs XLM for fees; investor needs ≥3 testnet USDC and XLM for fees/trustline reserves. No USDC is issued by the scripts.

```sh
# From repository root, after building contracts:
pnpm --filter @unir/backend contracts:deploy:testnet
pnpm --filter @unir/backend contracts:e2e:testnet
# A smoke run is single-use; explicitly deploy a fresh vault to repeat:
pnpm --filter @unir/backend contracts:deploy:testnet --fresh
pnpm --filter @unir/backend contracts:e2e:testnet
```

Default deploy preserves an existing manifest. Transactions are simulated, network-checked, signed, journaled before send and polled to **SUCCESS**. Calls default to a 1-testnet-XLM cap; WASM uploads to 5 XLM. Week-2 approved fee exceptions and their limits are documented in the linked runbook. No automatic resubmission on ambiguous outcomes. Inspect `backend/.contracts-testnet/` receipts after interruption; never delete journals to bypass reconciliation. See [script recovery/safety guide](../../backend/src/scripts/contracts/README.md).

Testnet resets can invalidate all addresses and links; redeploy with freshly funded testnet accounts after reconciling old local journals. The public manifest is not a mainnet configuration.

## Historical week-1 assertions and reports

E2E deposits 2 USDC, mints 0.005 of each mock stock directly to the vault at $100 (adds $2 NAV), then deposits 1 USDC for fewer shares per USDC. It checks exact balances, custody NAV, NAV/share, minted shares, confirmed receipts and source-account auth. Negative tests are **simulation-only**, assert exact root `VaultError` codes (stale=7, older per-feed=9, slippage=11, insufficient liquidity=12), and compare all balances, supply and vault instance storage before/after. Slippage tests include the >1bp floor-rounding rejection with nonzero computed shares.

It then redeems 0.5 shares for USDC, creates missing stock trustlines, and redeems all remaining shares in kind. Expected payouts are `(usdc_balance + 1) * shares / (supply + 1)` for USDC and `stock_balance * shares / (supply + 1)` for stocks; virtual-share dust is asserted, not swept. Payloads use current ledger/wall microsecond timestamps for each operation (with intentional stale/older fields only in negative cases).

Public incremental reports live at `backend/.contracts-testnet/e2e-<vault>.report.json`, with named balance/NAV snapshots, assertions, rejection classifications, confirmed hashes and Stellar Expert links. A stopped run retains its report and journal. Raw SDK errors/stacks and credentials are never logged.

## Historical week-1 on-chain evidence — 2026-10-31

- [Deployment manifest](../../contracts/deployments/testnet.json): the original v1 manifest, including **8 confirmed deployment/upload transactions**, is preserved under `history[0]` in v2.
- [Smoke report](../../contracts/deployments/sow-1/testnet-smoke.json): **283 assertions**, **9 confirmed transactions**, 7 exact-error negative simulations, and balance snapshots. Negative simulations were **not submitted transactions**.
- [Vault / uIDX](https://stellar.expert/explorer/testnet/contract/CDFBRYZCIFR6AHKKOACI6VWMULCBPEIMC6UAK6KJMQSV5N7AP5VEVXIW): `CDFBRYZCIFR6AHKKOACI6VWMULCBPEIMC6UAK6KJMQSV5N7AP5VEVXIW`
- [Mock Pyth](https://stellar.expert/explorer/testnet/contract/CAHNIYOFQT7XM6IJTFJ4S5USMOWZNZW2C6G7PT4B7BPXGF7OJ6EAUR6P): `CAHNIYOFQT7XM6IJTFJ4S5USMOWZNZW2C6G7PT4B7BPXGF7OJ6EAUR6P`

| Action                          | On-chain result                                                                      | Proof                                                                                                                                                         |
| ------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Deposit 2 USDC                  | Mint 2 uIDX instantly; $1/share                                                      | [Transaction](https://stellar.expert/explorer/testnet/tx/1cd5bdd57007796ddbcec7f75ec49684ab5a05e935458a9588691b402ab24547)                                    |
| Seed mock holdings              | Mint 0.005 each of AAPL/NVDA/TSLA/SPY directly to vault; mock $100 prices add $2 NAV | [AAPL transaction](https://stellar.expert/explorer/testnet/tx/dec43d11774ca1e3bd933c8ededa93e8ace5bc35bba7e7420afbdcbefcc4cf18); remaining receipts in report |
| Deposit 1 USDC                  | Mint 0.5 uIDX using increased custody NAV                                            | [Transaction](https://stellar.expert/explorer/testnet/tx/65699aee3f004d15f31a17b29686acec507d736d02b6ad45f0f1ae9e2c939437)                                    |
| Redeem 0.5 uIDX                 | Receive 0.9999999 USDC                                                               | [Transaction](https://stellar.expert/explorer/testnet/tx/d013765d9e8d8d5e7db0a39b79b2c96c66dea095a63ea5f6f0ba858bfde1f0b4)                                    |
| Redeem remaining 2 uIDX in-kind | Receive 2 USDC + 0.0049999 of each stock; real share supply becomes zero             | [Transaction](https://stellar.expert/explorer/testnet/tx/dc4bf37abcfe962b4e221c1bbda357409cd96a706bff9bb28a7bc914473b64ae)                                    |

Final vault residual: **1 USDC stroop and 1 base unit of each stock**, reserved by the virtual share. Investor USDC went from 40.9749000 to 40.9748999 (net cost 0.0000001 USDC, excluding XLM fees/reserves). Stocks were mocked/donated, **not purchased via a swap**. Rejected simulations covered stale payload/feed, older feed, insufficient USDC liquidity, deposit/redeem slippage and >1bp rounding loss; every rejection preserved balances/supply/instance state.

## Week 1 frontend verification

Verified 2026-11-03 locally with Node.js 24 and pnpm 12.16.1. No transaction was signed or submitted.

### Automated

- `pnpm --filter @unir/frontend typecheck` — pass.
- `pnpm --filter @unir/frontend lint:ci` — pass.
- `pnpm --filter @unir/frontend build` — pass; public `/` and `/vault` generated.
- `pnpm --filter @unir/frontend knip` — pass, no unused files/dependencies/exports.
- `pnpm --filter @unir/frontend test` — 10 tests pass: encoder golden vector and bounds, bigint formatting, report consistency, unsigned RPC reads, wrong network/oracle, missing/archived data, response validation.
- Separate temporary parity check — browser encoder equals the backend encoder (24 parity/range checks).
- Root lockfile parses; backend/root importers and all retained dependency resolutions match the prior commit.

### Browser

- Public `/vault` loaded successfully with no NestJS backend running and no session; no requests to backend port 3000.
- Live Testnet reads showed four constituents at 25%, max price age 300 seconds, not paused.
- Observed at ledger 5530979: USDC cash 0.0000001, four balances of 0.0000001, total value 0.0000401 USDC, real supply 0, NAV/share **402 USDC** at fabricated $100 prices. The zero-supply/dust explanation is visible; these are not fixed expected future balances or a usable investment quote.
- Refresh uses only `getNetwork` and `simulateTransaction`. Injected RPC failure hid live NAV and basket values, retained historical proof, and recovered after a successful manual refresh.
- Desktop/mobile (1440/390 CSS pixels), light/dark appearance, mobile navigation and horizontal table scrolling checked; no page-width overflow.
- The deployed vault and first deposit links opened on Stellar Expert; the deposit showed Successful at ledger 5488195. All nine evidence hashes are checked against the committed smoke report by tests.
- Signed-out dashboard redirected to sign-in; wallet picker opened.
- A disposable local **read-only API fixture** with USER role verified Overview and Wallet access. Its public investor address returned 0 uIDX from the real Testnet RPC. The fixture server and browser session were removed afterwards.

### Remaining manual pre-demo check

**Real SEP-10 authentication was not tested end-to-end:** the NestJS backend was not running, and no wallet signature was requested. Start the backend with its services, sign in using the intended testnet wallet, and verify the account/trustline actions before a demo that includes them. The USER-role fixture is UI coverage, not evidence of real authentication.

No contracts, backend APIs, deployment journals, private keys or on-chain state were changed.

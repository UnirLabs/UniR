# UniR week 1 — vault, SEP-41 shares and Mock Pyth

> **TESTNET ONLY.** Mock Pyth accepts arbitrary signatures. Anyone can fabricate a price; this deployment is not secure for real funds. Mock stocks are issuer-controlled test assets, **not** Robinhood/SODAX stocks. This is not an audited production vault.

## Build and local verification

Rust 1.91.1 (`rust-toolchain.toml`), `wasm32v1-none`, Stellar CLI 28.1.0. The workspace pins Soroban SDK 26.1.0, Pyth SDK 0.4.0 and OpenZeppelin tokens 0.7.3 for compatible Rust types. SDK-26 WASM was verified on Testnet protocol 29.

```sh
brew install stellar-cli # tested: 28.1.0
cd contracts
cargo test --workspace --locked                  # native tests; no WASM prerequisite
stellar contract build --locked                  # builds/optimizes the two contracts
cargo test --workspace --features wasm-tests --locked
cargo clippy --workspace --all-targets --features wasm-tests --locked -- -D warnings
cargo fmt --all --check
```

Build **before** `--features wasm-tests`: `contractimport!` loads both compiled artifacts. Do not use an unbuilt/stale WASM file to validate a source change. The test-only integration crate is not deployed. Keep `Cargo.lock`: its `ed25519-dalek` 2.2.0 resolution avoids SDK-26 testutils incompatibility with dalek 3.

Verified sizes: vault **27,067 bytes**, mock oracle **3,452 bytes** (both <128 KiB). Test suite: **25 tests**, including native and compiled-WASM lifecycle, upgrade/auth preservation, SEP-41, decimals/exponents, time checks, slippage, rollback and donation regression.

## Architecture and accounting

```text
Investor -- deposit(USDC, min_shares, price_update) --> IndexVault (also SEP-41 uIDX)
                                                       | verify_update(Bytes)
                                                       v
                                                   MockPythLazer
                                                       | payload Bytes
                                                       v
                                            official PythLazerClient parser
IndexVault -- token.transfer --> USDC SAC / basket SACs
```

- `index-vault/`: vault and share token at **one contract address**. OpenZeppelin owns balance/allowance accounting; SEP-41 includes transfer, transfer_from, approve, burn and burn_from. No external share-mint function.
- `mock-pyth-lazer/`: same public consumer/admin interface and error numbering as Pyth's Stellar verifier. Validates only envelope magic/length; **does not verify signatures, trusted signers, signer expiry, or recovery ID**. Admin signer management is retained for interface parity; it has no effect on mock verification.
- Pyth payloads contain price, exponent and microsecond feed timestamps. Vault validates all configured feeds, positive prices, exponent range [-18,18], missing/duplicate fields, payload/per-feed freshness, future timestamps (60s tolerance), and monotonic timestamps. `nav` does not advance timestamp high-water marks; successful deposit/redeem does.
- Constructor allows 1–10 unique constituent tokens/feeds, positive weights totaling 10,000 bps, constituent decimals 0–18, and **7-decimal USDC SAC**. Basket weights describe the target strategy; NAV uses **actual custody balances**, not weights or hypothetical positions. USDC is valued at $1. No swaps/rebalancing/keeper yet (week 2).
- NAV in USDC stroops: `A = cash + Σ floor(balance_i × price_i × 10^(7 + exponent_i − decimals_i))`. All amounts use checked integer arithmetic; overflows reject, never wrap.
- Shares have 7 decimals. With `S = total_supply`, the quote is `floor((A+1) × 10^7 / (S+1))`. Empty clean vault starts at $1/share.
- Deposit: authenticate the investor, compute **pre-transfer NAV**, pull USDC via SAC (no approval transaction), mint `floor(amount × (S+1)/(A+1))`. Caller supplies `min_shares`. Reject zero shares and floor-rounding losses >1bp, even if `min_shares` is weak.
- USDC redeem: `floor(shares × (A+1)/(S+1))`, with caller `min_usdc`; reject if idle USDC is insufficient. No automatic liquidation or silent change of payout asset.
- Explicit in-kind redeem works without oracle and while paused. Pays `floor((cash+1) × shares/(S+1))` USDC and `floor(balance_i × shares/(S+1))` of each stock. **Security correction to the initial plan:** all redemption paths reserve the same virtual share. Using actual `S` only for in-kind enabled profitable donation inflation. Residual assets are never swept, including on the last exit. This leaves dust and means a reused zero-supply vault need not restart at $1/share.
- Standard SEP-41 `burn`/`burn_from` only destroy shares; they **do not redeem assets**. Use `redeem` or `redeem_in_kind` for withdrawals. Recipients need classic asset trustlines; any failed transfer rolls back the entire invocation.
- Admin may pause deposits/USDC redemption, change oracle/max age/admin, and upgrade WASM. This is a trusted-admin MVP: an upgrade or malicious oracle can change safety assumptions. TTL is extended on calls; OZ handles share balance/allowance entries. No admin asset sweep.
- Replacing the mock with a real verifier also requires authentic signed LE-ECDSA updates, feed/market-hours policies and a security review; changing only an address does not make this production-ready.

## Testnet runbook

No Docker, Nest server, Postgres or Redis is needed for these standalone scripts. Next.js/NestJS scaffolds were already present; week 1 does not implement investor UI or week-2 keeper.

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

Default deploy preserves an existing manifest. Transactions are simulated, network-checked, signed, journaled before send and polled to **SUCCESS**. Calls are capped at 1 testnet XLM; WASM uploads at 5 XLM because vault code rent simulated at ~2.3 XLM. No automatic resubmission on ambiguous outcomes. Inspect `backend/.contracts-testnet/` receipts after interruption; never delete journals to bypass reconciliation. See [script recovery/safety guide](../backend/src/scripts/contracts/README.md).

Testnet resets can invalidate all addresses and links; redeploy with freshly funded testnet accounts after reconciling old local journals. The public manifest is not a mainnet configuration.

## Verified on-chain evidence — 2026-10-31

- [Deployment manifest](deployments/testnet.json): public addresses, feed IDs, WASM hashes and **8 confirmed deployment/upload transactions**.
- [Smoke report](deployments/testnet-smoke.json): **283 assertions**, **9 confirmed transactions**, 7 exact-error negative simulations, and balance snapshots. Negative simulations were **not submitted transactions**.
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

## References

- [Pyth Stellar consumer integration](https://docs.pyth.network/price-feeds/pro/use-prices-on-blockchain/stellar)
- [Pyth verifier source](https://github.com/pyth-network/pyth-lazer-public/tree/main/contracts/stellar/contracts/pyth-lazer-stellar)
- [Pyth SDK 0.4.0](https://docs.rs/pyth-lazer-stellar-sdk/0.4.0/pyth_lazer_stellar_sdk/)
- [OpenZeppelin Stellar tokens](https://docs.rs/stellar-tokens/0.7.3/stellar_tokens/)
- [SOW](../docs/sow_unir.docx.md), week 1

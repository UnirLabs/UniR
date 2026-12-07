# UniR contracts — vault, SEP-41 shares, Mock Pyth and Mock SODAX

> **TESTNET ONLY.** Mock Pyth accepts arbitrary signatures. Anyone can fabricate a price; this deployment is not secure for real funds. Mock stocks are issuer-controlled test assets, **not** Robinhood/SODAX stocks. This is not an audited production vault.

## Deployment and evidence

The live Testnet deployment (IndexVault/uIDX, MockPythLazer, MockSodax) is described by the v2 manifest [`deployments/testnet.json`](deployments/testnet.json), which embeds the original v1 manifest under `history`. The backend Keeper and scripts read this file; do not move it. Addresses and WASM hashes are listed in [architecture](../docs/architecture.md#testnet-deployment). A clean `stellar contract build --locked` reproduces all three deployed WASM hashes.

Smoke, API and dispatcher reports are kept per milestone under `deployments/sow-<n>/`. SOW 1 (v1 deploy, in-place v2 upgrade, 283/499/250-assertion smokes) is archived in [`deployments/sow-1/`](deployments/sow-1/) and explained in the [SOW 1 handover](../docs/sow-1/README.md). Operations: [runbook](../docs/runbook.md).

## Build and local verification

Rust 1.91.1 (`rust-toolchain.toml`), `wasm32v1-none`, Stellar CLI 28.1.0. The workspace pins Soroban SDK 26.1.0, Pyth SDK 0.4.0 and OpenZeppelin tokens 0.7.3 for compatible Rust types. SDK-26 WASM was verified on Testnet protocols 29 (v1 deploy) and 30 (v2 upgrade).

```sh
brew install stellar-cli # tested: 28.1.0
cd contracts
cargo test --workspace --locked                  # native tests; no WASM prerequisite
stellar contract build --locked                  # builds/optimizes the three contracts
cargo test --workspace --features wasm-tests --locked
cargo clippy --workspace --all-targets --features wasm-tests --locked -- -D warnings
cargo fmt --all --check
```

Build **before** `--features wasm-tests`: `contractimport!` loads the compiled artifacts. Do not use an unbuilt/stale WASM file to validate a source change. The test-only integration crate is not deployed. Keep `Cargo.lock`: its `ed25519-dalek` 2.2.0 resolution avoids SDK-26 testutils incompatibility with dalek 3.

Verified v2 sizes: vault **33,533 bytes**, Mock SODAX **15,762 bytes**, oracle **3,452 bytes** (all <128 KiB). WASM-enabled suite: **72 tests**, including strict-auth swaps, failed-fill rollback, reserve/slippage/replay protection, sell→redeem, and an actual v1-WASM→v2 upgrade rehearsal. The immutable v1 (`week1`) fixture/provenance is under `integration-tests/fixtures/`.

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
- [`mock-sodax/`](mock-sodax/README.md): test-only atomic inventory swaps, explicit token/feed registration, zero-fee default, checked decimal/exponent quotes and strict nested SAC authorization tests. `index-vault/src/sodax.rs` supplies the custody-verifying adapter; the Nest background worker plans/dispatches/reconciles durable intents. See its README for ABI and errors.
- `mock-pyth-lazer/`: same public consumer/admin interface and error numbering as Pyth's Stellar verifier. Validates only envelope magic/length; **does not verify signatures, trusted signers, signer expiry, or recovery ID**. Admin signer management is retained for interface parity; it has no effect on mock verification.
- Pyth payloads contain price, exponent and microsecond feed timestamps. Vault validates all configured feeds, positive prices, exponent range [-18,18], missing/duplicate fields, payload/per-feed freshness, future timestamps (60s tolerance), and monotonic timestamps. `nav` does not advance timestamp high-water marks; successful deposit/redeem does.
- Constructor allows 1–10 unique constituent tokens/feeds, positive weights totaling 10,000 bps, constituent decimals 0–18, and **7-decimal USDC SAC**. Basket weights describe the target strategy; NAV uses **actual custody balances**, not weights or hypothetical positions. USDC is valued at $1. The Keeper targets those weights while preserving the configured cash reserve; NAV remains custody-based.
- NAV in USDC stroops: `A = cash + Σ floor(balance_i × price_i × 10^(7 + exponent_i − decimals_i))`. All amounts use checked integer arithmetic; overflows reject, never wrap.
- Shares have 7 decimals. With `S = total_supply`, the quote is `floor((A+1) × 10^7 / (S+1))`. Empty clean vault starts at $1/share.
- Deposit: authenticate the investor, compute **pre-transfer NAV**, pull USDC via SAC (no approval transaction), mint `floor(amount × (S+1)/(A+1))`. Caller supplies `min_shares`. Reject zero shares and floor-rounding losses >1bp, even if `min_shares` is weak.
- USDC redeem: `floor(shares × (A+1)/(S+1))`, with caller `min_usdc`; reject if idle USDC is insufficient. No automatic liquidation or silent change of payout asset.
- Explicit in-kind redeem works without oracle and while paused. Pays `floor((cash+1) × shares/(S+1))` USDC and `floor(balance_i × shares/(S+1))` of each stock. **Security correction to the initial plan:** all redemption paths reserve the same virtual share. Using actual `S` only for in-kind enabled profitable donation inflation. Residual assets are never swept, including on the last exit. This leaves dust and means a reused zero-supply vault need not restart at $1/share.
- Standard SEP-41 `burn`/`burn_from` only destroy shares; they **do not redeem assets**. Use `redeem` or `redeem_in_kind` for withdrawals. Recipients need classic asset trustlines; any failed transfer rolls back the entire invocation.
- Admin may pause deposits/USDC redemption, change oracle/max age/admin, and upgrade WASM. This is a trusted-admin MVP: an upgrade or malicious oracle can change safety assumptions. TTL is extended on calls; OZ handles share balance/allowance entries. No admin asset sweep.
- Replacing the mock with a real verifier also requires authentic signed LE-ECDSA updates, feed/market-hours policies and a security review; changing only an address does not make this production-ready.

## Execution ABI (v2)

The v1 `Config`, storage keys, SEP-41 functions and error numbers remain intact.
Separate execution storage adds `set_execution(execution)`,
`execution_config()`, `execute_swap(intent_id, token_in, token_out, amount_in,
min_amount_out, price_update)` and `swap_record(intent_id)`. The configured keeper
must authorize; only registered USDC↔constituent pairs execute. Oracle floors,
exact input/output custody deltas, persistent intent receipts and atomic rollback
are enforced on-chain. Archived receipts must be restored, not treated as absent.
The live configuration uses a **10% USDC reserve**, **1% maximum slippage**, and a
zero-fee mock AM. A low-watermark trigger refills to the full reserve via sell legs.

## Testnet scripts

Deploy, upgrade and smoke scripts live in [`backend/src/scripts/contracts`](../backend/src/scripts/contracts/README.md). Transactions are simulated, network-checked, signed, journaled before send and polled to **SUCCESS**; ambiguous outcomes are never resubmitted. Testnet resets can invalidate all addresses and links; redeploy with freshly funded testnet accounts after reconciling old local journals. The public manifest is not a mainnet configuration. The SOW 1 week-1 runbook and on-chain evidence are archived in [week1-vault-oracle.md](../docs/sow-1/week1-vault-oracle.md).

## References

- [Pyth Stellar consumer integration](https://docs.pyth.network/price-feeds/pro/use-prices-on-blockchain/stellar)
- [Pyth verifier source](https://github.com/pyth-network/pyth-lazer-public/tree/main/contracts/stellar/contracts/pyth-lazer-stellar)
- [Pyth SDK 0.4.0](https://docs.rs/pyth-lazer-stellar-sdk/0.4.0/pyth_lazer_stellar_sdk/)
- [OpenZeppelin Stellar tokens](https://docs.rs/stellar-tokens/0.7.3/stellar_tokens/)
- [SOW 1](../docs/sow-1/sow.md) and its [handover](../docs/sow-1/README.md)

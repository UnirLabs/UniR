# Mock SODAX — TESTNET ONLY

Inventory-backed atomic mock, **not** SODAX's real Asset Manager, bridge, or wire protocol.
Mock Pyth accepts fabricated prices. Never deploy this combination with real funds.

## Public ABI

Signatures below omit the implicit `Env` argument. Mutations and quotes return
`Result<_, SodaxError>`; `markets` returns its map directly.

```text
__constructor(admin: Address, oracle: Address, max_price_age_secs: u64, fee_bps: u32) -> ()
set_market(token: Address, feed_id: u32, decimals: u32) -> ()
set_fee_bps(fee_bps: u32) -> ()
transfer(from: Address, token: Address, amount: u128, to: Bytes, data: Bytes) -> i128
quote(token_in: Address, token_out: Address, amount: u128, price_update: Bytes) -> i128
inventory(token: Address) -> i128
markets() -> Map<Address, Market>
withdraw(token: Address, to: Address, amount: i128) -> ()
upgrade(new_wasm_hash: BytesN<32>) -> ()

Market { feed_id: u32, decimals: u32 }
SwapData { token_out: Address, min_amount_out: i128, price_update: Bytes }
```

Only the `transfer` arguments mirror the public SODAX SDK's Stellar Asset Manager
call. **Mock-defined encoding:** `to = XDR(Address)` and `data = XDR(SwapData)`
using Soroban `ToXdr`/`FromXdr` (ScVal XDR, not raw account bytes).

- Pass **0** (`DEFAULT_FEE_BPS`) to the constructor. Configurable fees are 0–10,000 bps.
- Register mock USDC explicitly with `set_market(usdc, 0, 7)` before trading.
  Feed zero means fixed $1 **only for that registered token**. Unknown tokens are
  rejected on either side; only one token may claim each feed, including zero.
- Register stocks with their nonzero Pyth feed IDs and actual SEP-41 decimals.
  Registration verifies `decimals()`; decimals must be 0–18. The registry is bounded
  at 16 markets. Admins may update existing markets even when full.
- `amount` must fit a positive `i128`; `min_amount_out` and quoted output must be
  strictly positive. Same-token swaps and manager-as-source/recipient are rejected.
- Both prices come from the same verified Pyth payload (except the explicit $1 market).
  Enforce positive prices, exponents -18–18, unique required feeds, payload/feed
  freshness and at most 60 seconds future skew. Feed time cannot exceed payload time.
  This AM has no investor timestamp high-water mark; any sufficiently fresh update
  may be quoted. Payloads are bounded at 4096 bytes.
- Inventory is funded separately. Buys accumulate USDC inventory to fund sells.
  `withdraw` and upgrades are admin-only. This is a trusted-admin mock for standard
  SEP-41 tokens, not a permissionless exchange supporting fee-on-transfer tokens.

## Quote and authorization

The output is a **single final floor** of:

```text
amount × price_in × (10_000 − fee_bps) × 10^(exp_in − decimals_in − exp_out + decimals_out)
--------------------------------------------------------------------------------------
                                 price_out × 10_000
```

Negative scale puts the power of ten in the denominator. Checked U256 intermediates
avoid intermediate rounding to USDC stroops and reject overflow; the final output
must fit positive `i128`. Quotes do not require inventory, but fills do.

An account signs exactly `AM.transfer(...) → token_in.transfer(from, AM, amount)`.
A contract caller's direct AM call automatically satisfies `from.require_auth()`;
that does **not** authorize the nested SAC debit. The caller must preauthorize
`token_in.transfer(caller, AM, amount)` with `authorize_as_current_contract`.
The AM's direct inventory payout to the output SAC needs no mocked or external auth.
Unit tests prove failure without the nested authorization and success with it,
without using `mock_all_auths` anywhere in this crate.

Successful fills publish `IntentFilled` with topics `("intent_filled", id: u64)`
and map data `{ from, token_in, token_out, amount_in, amount_out }`. IDs start at 1;
failed fills leave balances and sequence unchanged. The sequence is an event ID,
**not** a keeper idempotency key. Keeper intent replay protection belongs to the
vault adapter (a subsequent plan step).

Global config, bounded markets and sequence use instance storage with TTL extension
(threshold 100,000; target 500,000 ledgers). Archived instance state must be restored
through transaction simulation/restore before use; never redeploy/reset the sequence
to work around archival. No temporary storage or automatic nonce deletion is used.

## Errors

| Code | Error                   |
| ---: | ----------------------- |
|    1 | `NotInitialized`        |
|    2 | `InvalidConfig`         |
|    3 | `InvalidAmount`         |
|    4 | `UnregisteredMarket`    |
|    5 | `InvalidMarket`         |
|    6 | `InvalidXdr`            |
|    7 | `OracleVerifyFailed`    |
|    8 | `StalePrice`            |
|    9 | `FuturePrice`           |
|   10 | `MissingFeed`           |
|   11 | `DuplicateFeed`         |
|   12 | `InvalidPrice`          |
|   13 | `Arithmetic`            |
|   14 | `Slippage`              |
|   15 | `InsufficientInventory` |
|   16 | `InvalidSwap`           |

`InvalidXdr` covers empty/oversized inputs and valid ScVals with the wrong type.
Soroban SDK 26 `FromXdr` **traps on malformed binary XDR** instead of returning a
conversion error; those failures (like missing authorization or SAC failures) are
host errors and atomically roll back. Clients must handle both error categories.

Run `cargo test -p unir-mock-sodax --locked` from `contracts/` for the unit suite.

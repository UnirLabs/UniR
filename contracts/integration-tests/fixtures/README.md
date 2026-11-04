# Deployed week-1 vault fixture

`unir_index_vault_week1.wasm` is the **actual deployed week-1 binary**, fetched
read-only from Stellar Testnet on **2026-11-04**, not rebuilt from current source.

- Contract: `CDFBRYZCIFR6AHKKOACI6VWMULCBPEIMC6UAK6KJMQSV5N7AP5VEVXIW`
- RPC: `https://soroban-testnet.stellar.org`
- Network passphrase: `Test SDF Network ; September 2015`
- Size: **27,067 bytes**
- SHA-256: `a24bd3ebc0fe7d4019b859417abc1f10186ccab7a7c017bd7705c6e70b70a447`
- Expected hash: immutable [`week1-provenance.json`](week1-provenance.json), captured from
  `contracts/deployments/testnet.json` version 1 before upgrade. The live manifest may advance to v2.
- Original upload transaction:
  `abbf6a49273718f4b096c307c51f3a35e1931c424e688afc9d5e23c0e4aa5bcf`
  (ledger 5488177); deployment ledger 5488186.

Retrieval command, from repository root:

```sh
stellar contract fetch \
  --contract-id CDFBRYZCIFR6AHKKOACI6VWMULCBPEIMC6UAK6KJMQSV5N7AP5VEVXIW \
  --rpc-url https://soroban-testnet.stellar.org \
  --network-passphrase 'Test SDF Network ; September 2015' \
  --no-cache \
  --out-file contracts/integration-tests/fixtures/unir_index_vault_week1.wasm
```

The downloaded bytes were SHA-256 checked against the manifest immediately.
The native `deployed_week1_fixture_matches_manifest_sha256` regression test repeats
that check offline. Testnet may reset or the live address may later be upgraded;
never silently replace this pinned fixture with a different hash.

With `--features wasm-tests`, the upgrade test registers this fixture, populates
v1 state through its public ABI, then upgrades to the **freshly built, distinct
v2 WASM hash**. It compares all old instance/persistent/temporary storage values,
plus custody, balances, allowance, total supply, metadata, Config, constituents,
and payload/per-feed oracle high-water marks. It then configures execution and
executes a strictly authenticated swap with a compiled-WASM AM and oracle.

This is a local upgrade rehearsal using deployed **code**, not a snapshot of live
investor state. It submits no network transactions and needs no signing identity.
Run `stellar contract build --locked` from `contracts/` before the WASM tests.

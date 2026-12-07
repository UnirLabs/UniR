# TESTNET mock keeper

This background worker encodes **unsigned testnet mock oracle prices** anchored to
delayed Yahoo Finance stock quotes by default (`MOCK_PRICE_SOURCE=yahoo`, falling
back to last-known cached quotes or `$100` if upstream is unreachable). It does not
expose an API or perform deployment/funding. Start with `pnpm --filter @unir/backend
start:bg:dev` from the repository root after applying migrations.

## Configuration

- `MOCK_PRICE_SOURCE=yahoo` (default) or `fixed`: `yahoo` fetches `AAPL`, `NVDA`,
  `TSLA`, and `SPY` from Yahoo Finance (`MOCK_PRICE_TTL_MS=60000`,
  `MOCK_PRICE_TIMEOUT_MS=5000`) while keeping payload timestamps fresh against
  ledger time. Set `MOCK_PRICE_SOURCE=fixed` for deterministic `$100` E2E smoke
  runs (`e2e-week4-testnet.ts`).
- `KEEPER_ENABLED=false` by default: no keeper queue/consumer/repeat job or RPC calls.
- `KEEPER_MODE=execute` (default) plans and signs swaps. `KEEPER_MODE=observe` only
  ingests vault events (deposit/redeem/swap) into this database for
  `/v1/vault/activity` and portfolio reads: it never reads `UNIR_KEEPER_SECRET_KEY`,
  takes no price snapshot, plans nothing and sends no transaction. Observed events are
  stored `processed=true`, so switching that database to `execute` later does not
  replay swaps another signer already made. `/v1/keeper/status` reports
  `enabled=false` for an observer. Use it for local development while the VPS keeper
  signs: two `execute` keepers on one key in different databases are not locked
  against each other.
- Enabled requires `STELLAR_NETWORK=TESTNET`, HTTPS `STELLAR_RPC_URL`, and
  `UNIR_KEEPER_SECRET_KEY` via Nest ConfigService. The key must match the public v2
  manifest's keeper, differ from its issuer/admin, and differ from optional
  `UNIR_INVESTOR_SECRET_KEY` / `UNIR_INVESTOR_PUBLIC_KEY`.
- `KEEPER_MANIFEST_PATH`: absolute, or relative to the repository root. Default:
  `contracts/deployments/testnet.json`; resolution is independent of cwd/src/dist.
- `KEEPER_START_LEDGER`: defaults to `executionStartLedger`. No retention clamping:
  missing RPC history requires an operator backfill/provider with retained history.
- `KEEPER_POLL_INTERVAL_MS=5000`, `KEEPER_MIN_LEG_USDC=0.01` (minimum allowed),
  `KEEPER_LOW_WATERMARK_BPS=5000` (fraction of the reserve).
- Chain execution config must match the approved keeper, asset manager, reserve
  **1000 bps**, slippage **100 bps**. USDC, oracle, constituents/weights/decimals,
  admin and all three WASM hashes are checked before executing. Paused/stale or
  mismatched deployments stop safely.

The public parser is `libs/soroban/keeper-deployment.ts`. It accepts only v2 with
confirmed SUCCESS receipts (hash + ledger), `contracts.mockSodax`,
`wasmHashes.mockSodax`, public `keeper`, `executionStartLedger`, linked `upgrades`,
and complete v1 manifests in `history`. It needs no admin secret or script imports.

## Durable state and recovery

`keeper_cursor`, `vault_event` and `swap_intent` extend `AbstractEntity`. All amount
columns are decimal strings; planning uses bigint exclusively. Event types, swap
sides and statuses are numeric enums in `keeper.entity.ts`.

- Every RPC page commits events (deduplicated) and cursor in one transaction.
  RPC scans cover at most 10,000 ledgers even with empty/short pages; the cursor
  advances only across the scanned window, not directly to the tip. A bounded
  backlog resumes next tick before planning. Explicit failed events are ignored.
- All PLANNED legs and the trigger's processed marker commit together. The ID is
  SHA-256 of `vault|eventId|numericSide|constituentToken`. No clock/random retry IDs.
- Immediately before preparing each **unsent PLANNED** leg, read its persisted
  original trigger (including auto reserve checks), verify no on-chain receipt,
  and replan against a fresh on-chain holdings snapshot using per-holding oracle
  prices. Only the matching intent
  ID may proceed; persist changed `amountIn`/`minOut` before preparation. Never
  recreate confirmed/skipped legs or change their IDs/indexes. New deposits get
  their own stable trigger IDs, not retry IDs for old legs.
- A leg no longer present in that plan becomes terminal **CANCELLED=6**, with
  `txHash=null` and no preparation/send. This safe no-execution status does not
  block remaining legs or later events; it is never automatically revived.
- Before hash journaling, unknown RPC/transport errors retain **PLANNED**, store
  only a sanitized transient message and stop the current tick. A later tick may
  revalidate/prepare the same unsent ID. Definite `PublicError` validation or
  `VaultSimulationError` failures remain FAILED/manual; raw errors never persist.
- A dedicated connection holds a signer-scoped PostgreSQL advisory lock across a
  tick, including RPC awaits. BullMQ concurrency 1 is not the distributed lock.
  A partial unique index also permits only one SUBMITTED transaction per signer.
- Hash, expiry and submission ledger commit **before send**. Signed XDR/seeds are
  never persisted. Crash-before-send is intentionally unresolved, not replayed.
- Reconciliation never resends. CONFIRMED requires RPC SUCCESS, matching envelope
  hash/source/method/arguments, return amount, and matching on-chain swap receipt.
  ERROR/PENDING/DUPLICATE/TRY_AGAIN_LATER are not confirmation.
- NOT_FOUND beyond provider retention stays SUBMITTED/manual indefinitely. Inside
  retention it may become EXPIRED only after ledger close time is strictly past
  expiry and a simulation at least as recent as that ledger proves receipt absent.
  Restore errors/stale reads/present receipts without matching SUCCESS remain
  unresolved. Never infer absence from an RPC exception.
- SUBMITTED, FAILED and EXPIRED block all new signing/planning for that signer.
  There are **no automatic failed/expired retries**. Operator recovery must first
  reconcile the public hash and receipt; any explicitly approved retry must retain
  the original intent ID. Do not clear unknown outcomes to make the worker run.
- A healthy/no-supply/dust basket creates no tick intents. Reserve checks use one
  stable trigger per investor event, not one new identifier per ledger.

The generated migration was applied during the live SOW 1 (week 2) verification. The actual
Nest worker confirmed 16 BUY and 4 SELL swaps, with source-signature, envelope,
on-chain receipt and custody checks. See the [archived evidence](../../../../docs/sow-1/week2-sodax-keeper.md).

The default prepared fee cap is 1 testnet XLM per call. For keeper swaps only,
`KEEPER_TESTNET_MAX_SWAP_FEE_STROOPS` accepts a positive integer up to
`1000000000` (100 XLM) with exact TESTNET configuration. It limits the total
prepared fee, not a fixed price to pay. If unset, the legacy
`UNIR_TESTNET_MAX_CALL_FEE_STROOPS` override (≤10 XLM) still applies. Standalone
scripts ignore the keeper-only setting. Changing the cap does not retry failed intents. Source authorization remains
mandatory; legacy and protocol-30 AddressV2 credentials are never signed by the
worker. Disabled-worker startup and mocked-RPC/DB tests spend nothing.

## Known limitation: reserve-check attribution

A reserve check reads a **live** chain snapshot, while `latestTrigger` reads only events that have already been ingested. If a redeem lands between the last ingested page and the snapshot, the refill SELL legs are planned under `reserve:<previous investor event>` (no `txHash`) instead of under the redeem. Execution is still correct: intent IDs are stable and receipts are verified. However, `GET /v1/keeper/intents?triggerTx=<redeem>` then returns 0 rows, and the investor tracker shows "No swaps needed". This was observed in the SOW 1 final smoke (see [handover](../../../../docs/sow-1/README.md#known-limitations)). A future fix should skip the reserve check until ingestion has covered the snapshot ledger.

## Operator backfill: RPC retention gap

Public testnet RPC keeps about seven days of ledgers. If the worker was stopped for
longer, it fails with `Keeper event history gap; manual backfill required`. The
worker never clamps to retention. Two recovery paths exist:

1. Point `STELLAR_RPC_URL` at a provider whose retention covers the saved cursor.
2. Prove the gap is empty, then advance the cursor:

```sh
# Stop the worker first. Dry-run (default) writes evidence only:
pnpm --filter @unir/backend keeper:cursor:advance
# After reviewing the evidence JSON:
pnpm --filter @unir/backend keeper:cursor:advance --confirm
```

`src/scripts/keeper/advance-cursor.ts` aborts unless **all** gates pass: exact
TESTNET configuration and manifest vault; a saved cursor exists; no PLANNED,
SUBMITTED, FAILED or EXPIRED intents and no unprocessed events; the latest
Stellar Expert archived vault event (ledger decoded from its TOID) is at or before
the saved `lastLedger` (strictly before it if a partial-page cursor is saved); and
an RPC `getEvents` scan of the whole retention window (10,000-ledger pages,
starting 20 ledgers above `oldestLedger`) returns zero vault events. With
`--confirm` it sets `lastLedger` to the scanned tip and `cursor = null` in one
transaction that locks the row and requires it to be unchanged. Sanitized evidence
is written to `backend/.contracts-testnet/keeper-cursor-advance-<time>.json`
(ignored). It does not sign, send, reset the database, or touch intents/events.

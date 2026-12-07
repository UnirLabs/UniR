# Public keeper read API

All routes are read-only and public under the existing URI versioning scheme:

- `GET /v1/keeper/status`
- `GET /v1/keeper/intents?page=1&limit=10&order=DESC&status=3&depositTx=<64-hex>&triggerTx=<64-hex>`
- `GET /v1/keeper/intents/<64-hex-intent-id>`

The application retains its existing `/v1` routes so current frontend auth and account calls keep working.
A reverse proxy may add an external `/api` prefix; the HTTP tests also exercise that optional prefix.

`limit` is 1–100; `page` is 1–1,000,000. The list uses the shared
`PageOptionsDto`, `paginate` helper and `OffsetPaginatedDto` (`data` + `pagination`).
Ordering is stable by creation time then intent ID. `depositTx` joins the intent's
trigger to a **DEPOSIT** event, not to the swap's transaction hash. `triggerTx`
joins the trigger event of **any** type — DEPOSIT, REDEEM or
REDEEM_IN_KIND — so the investor app can track BUY legs after a deposit and SELL
legs after a redeem with the investor's own transaction hash. Filters are
combined (AND). Uppercase hexadecimal IDs/hashes are accepted and normalized.

Status filters are numeric: `1 PLANNED`, `2 SUBMITTED`, `3 CONFIRMED`, `4 FAILED`,
`5 EXPIRED`, `6 CANCELLED`. Responses include both numeric `status`/`side` and readable
`statusLabel`/`sideLabel`. Integer amounts and ledger/time-bound values retain
their decimal-string representations. Malformed query/path values return the
project-standard 422; unknown valid intent IDs return 404. Database failures
become a fixed 503 without the original SQL/driver error or cause.

The status response uses public v2 manifest data and database snapshots only.
`ready` refers to **read-model readiness**, never worker liveness, recent RPC
health, or a current on-chain attestation. `workerLiveness` is explicitly
`UNKNOWN`; inspect the cursor timestamp. Counts/latest rows are scoped to the
manifest vault. Failed/expired rows report `MANUAL_REVIEW`; submitted rows report
`UNRESOLVED_TRANSACTION`. A missing cursor reports `AWAITING_INGESTION`.
Disabled or unsupported/missing/v1 deployment states return HTTP 200 with
`ready: false`; unavailable counts are `null`, not fabricated zeroes. In those
states the status endpoint does not require the keeper tables. Lists/details can
still read historical rows independently of the manifest or enabled flag.

`KeeperReadModule` imports only TypeORM entities/repositories. API configuration
never loads the worker's keeper factory; the background module loads the worker
lazily, only for a background application with the keeper enabled. The HTTP API
needs **no signing key** even if `KEEPER_ENABLED=true`. It never constructs a
keeper signer, registers a keeper queue or calls Stellar RPC. Public deployment
loading reads only `KEEPER_ENABLED` and `KEEPER_MANIFEST_PATH`.

Explicit query projections and response allowlists exclude stored error text,
event payloads, audit identities and private configuration. No write/retry/admin
endpoint is provided.

Live SOW 1 (week 2) verification found 20 CONFIRMED records (16 BUY, 4 SELL), all four
deposit filters returned four legs, detail lookup matched, and invalid/unknown
IDs returned 422/404. The read-model snapshot is published at
[`contracts/deployments/sow-1/testnet-week2-keeper-api.json`](../../../../contracts/deployments/sow-1/testnet-week2-keeper-api.json).

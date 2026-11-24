# Public portfolio read API

Read-only, public route under the existing URI versioning scheme:

- `GET /v1/portfolio/:address`

Summarizes an investor's uIDX vault position from indexed `vault_event` rows
(`DEPOSIT`, `REDEEM`, `REDEEM_IN_KIND`, up to 1,000 chronological events) using
average-cost accounting in integer base units (7 decimals, encoded as decimal
strings):

- `sharesFromEvents`: net uIDX shares reconstructed from vault events.
- `costBasisUsdc`: remaining average cost basis in USDC base units.
- `realizedPnlUsdc`: realized PnL in USDC base units from `REDEEM` events only.
  `REDEEM_IN_KIND` reduces cost basis proportionally without contributing to
  realized PnL; its aggregated token payouts are returned in `inKindPayouts`.
- `basisIncomplete`: `true` if a redemption exceeded tracked shares (e.g. uIDX
  received via a SEP-41 transfer outside the vault).
- `indexing`: `{ enabled, indexedThroughLedger }` from `KEEPER_ENABLED` and
  `keeper_cursor`. Event ingestion only advances while `KEEPER_ENABLED=true`.

Malformed Stellar G-addresses return `422`. Missing deployment manifest or
database failures return a sanitized `503`.

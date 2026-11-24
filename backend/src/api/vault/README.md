# Public vault read API

These routes are read-only and public. They use the existing URI versioning
scheme. Amounts and ledgers are **decimal strings** in 7-decimal base units
(USDC and uIDX). Times are ISO-8601 UTC strings. The full contract is in
`plans/vault-api-contract.md`.

The module imports TypeORM entities only (`NavSnapshot`, `VaultEvent`). It does
not import the background workers. The vault id and `launchAt` come from the public
deployment manifest, which `KeeperPublicDeployment` loads. If the manifest is
missing or the database fails, the routes return a sanitized `503`. Invalid
query parameters return `422`.

## `GET /v1/vault/nav-history?range=1D|1W|1M|3M|ALL` (default `1M`)

`nav_snapshot` holds two kinds of rows. LIVE rows come from the background
sampler. BACKFILL rows come from `scripts/nav-history/backfill-nav.ts`. Both
kinds form one continuous series, and `kind` is never exposed.

- **Window:** `now − range`. `ALL` returns every row.
- **Buckets:** 1D raw, 1W 1h, 1M 4h, 3M/ALL 1d. Each bucket keeps its last value
  (SQL `DISTINCT ON`). A bucket is widened when needed to keep ≤ 200 points.
  `t` is the timestamp of the sample that was kept.
- **`stats.change`:** last − first `navPerShare` in the window, with `bps`. It is
  `{ abs: "0", bps: null }` when there are fewer than 2 points.
- **`stats.apyBps`:** `(NAV_latest / NAV_{latest−d})^(365/d) − 1`, in bps. `d`
  is `min(30, whole days since the first snapshot)`. When `d < 7`, both
  `apyBps` and `apyWindowDays` are `null`. This is the annualized NAV/share
  price return of equities. It is not yield.
- **`stats.depositors`:** distinct `payload->'topics'->>1` investors whose net
  shares from DEPOSIT − REDEEM − REDEEM_IN_KIND are above 0. This query reuses
  the portfolio JSON-path index.
- **`stats.latest`:** the newest snapshot, or `null` when the table is empty.

## `GET /v1/vault/activity?page=&limit=&type=`

This route lists DEPOSIT (1), REDEEM (2) and REDEEM_IN_KIND (3) `vault_event`
rows for the manifest vault. Rows are sorted newest first (`ledger DESC,
eventId DESC`). The route uses standard offset pagination (`limit` 1–50,
default 20).

Each item has `eventId`, `type`, `typeLabel`, the full `investor` G-address,
`shares`, `usdcAmount`, `txHash`, `ledger` and `createdAt`. `usdcAmount` is null
for in-kind redemptions. The payload is decoded with
`api/portfolio/position-summary.ts`. Raw payloads are never returned.

`createdAt` is the time the indexer wrote the row. It is not the ledger close
time. `GET /v1/keeper/intents` items also include `createdAt`, so the frontend
Activity tab can merge both feeds by time.

## Populating data

- **Sampler:** set `NAV_HISTORY_ENABLED=true` (and optionally
  `NAV_HISTORY_INTERVAL_MS`, default `600000`), then run
  `pnpm --filter @unir/backend start:bg:dev`. The sampler simulates vault `nav`
  with live market prices and the keeper as the source account only. It holds
  no signing key and works independently of `KEEPER_ENABLED`. Only fresh live
  quotes are stored. The tick is skipped and a warning is logged when the price
  source is `fallback` ($100 placeholders) or `fixed` ($100 smoke-test prices),
  or when any feed quote is stale.
- **Backfill:** `pnpm --filter @unir/backend nav:backfill` does a dry run.
  Adding `--apply` writes. The series is hourly, from the deployment
  `createdAt` to the first LIVE snapshot (or now). It is shaped by Yahoo hourly
  closes:
  `index = 10% + 90% × Σ wᵢ·Pᵢ(t)/Pᵢ(t₀)`. Missing hours are carried forward.
  The series is scaled so its last point equals the first LIVE NAV/share. When
  there is no LIVE row yet, the current simulated NAV is used. If Yahoo fails,
  a seeded random walk (σ≈1.5%/trading day) is used instead. `--apply` deletes
  every BACKFILL row for the vault from `createdAt` onward and inserts the new
  series in one transaction. LIVE rows are never touched, so reruns are
  idempotent.
- **Closing the seam:** a backfill run before the first LIVE sample ends at
  "now" and is anchored to the NAV simulated at that moment. Once the sampler
  has stored its first LIVE row, rerun `nav:backfill --apply` once. The rerun
  re-anchors the series to the first LIVE NAV/share and removes the earlier
  backfill rows that overlap the live series.

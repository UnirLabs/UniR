# Week 4 — Final acceptance smoke

> **Archived — SOW 1 (26 Oct–24 Nov 2026), closed 2026-12-03.** This page is a frozen record of the SOW 1 final acceptance run. The run is complete and must not be repeated on this vault. For current operations see the [runbook](../runbook.md); for the results see the [handover](README.md#week-4-final-end-to-end-smoke--2026-11-21).

The procedure below was previously §4 of the operator runbook and the "Week-4 final acceptance smoke" section of the [contract scripts guide](../../backend/src/scripts/contracts/README.md). The text is kept as it was recorded.

## Procedure (from the runbook)

`contracts:e2e:week4:testnet` signs **only investor** transactions. The real Keeper worker must perform every swap. It runs against the current live vault, which may already have a supply, and leaves any earlier investor position untouched. The steps:

1. Preflight checks: WASM hashes, execution config, trustlines, ≥ 2 USDC, and an idle Keeper API.
2. Deposit 2 USDC; the minted shares must equal the exact NAV quote.
3. Wait for 4 Keeper BUY legs. Each one is checked against the signer, envelope, receipt, custody delta and the API record.
4. Two simulation-only negatives: deposit slippage (#11) and redeem above idle cash (#12).
5. A USDC redemption that drains 90% of idle cash. Wait for 4 Keeper SELL legs and confirm the reserve is restored.
6. In-kind exit of the shares left from this run. The final investor shares and supply must equal their starting values.

```sh
# Worker and API running (runbook §2). Fee override only with explicit approval (≤ 10 XLM, process-local):
UNIR_SMOKE_API_URL=http://localhost:3002 \
UNIR_TESTNET_MAX_CALL_FEE_STROOPS=100000000 \
  pnpm --filter @unir/backend contracts:e2e:week4:testnet
```

- The journal and report are written to `backend/.contracts-testnet/e2e-week4-<vault>.json` and `.report.json`. Copy a reviewed SUCCESS report to `contracts/deployments/`.
- The run is **single-use per vault**. A stopped run can only be continued with:
  - `--resume-empty`: allowed only when no transaction was recorded.
  - `--resume-confirmed`: allowed only when the report is STOPPED and every recorded deposit/redeem is SUCCESS. Each hash, source, ledger, set of arguments and return value is re-verified on-chain first, and nothing is resent. The original snapshots are reused.
- If the worker also needs a higher fee ceiling (storage rent after a long idle period), start it with the same process-local override. **Restart it without the override afterwards.**

The completed run from 2026-11-21 is recorded in [`contracts/deployments/sow-1/testnet-week4-smoke.json`](../../contracts/deployments/sow-1/testnet-week4-smoke.json). Do not rerun it: its journal is complete.

## Script detail (from the contract scripts guide)

The script signs only investor transactions; every swap must come from the real worker. It works against the current live vault, even one with an existing supply, and leaves earlier investor positions untouched.

1. **Preflight:** WASM hashes, `execution_config()`, investor trustlines, ≥ 2 USDC, and a Keeper API (`UNIR_SMOKE_API_URL`, HTTPS or `http://localhost`) that is enabled and ready with zero PLANNED/SUBMITTED/FAILED/EXPIRED intents. The Keeper seed is never loaded.
2. **Deposit:** 2 USDC with `min_shares` set to the exact quote. Wait for 4 BUY fills, each verified the same way as in week 2 (signer, envelope, receipt, custody and AM deltas).
3. **API cross-check:** every fill is looked up by intent ID (`/v1/keeper/intents/<id>`). The trigger attribution, including `triggerTx` row counts, is recorded rather than assumed.
4. **Negatives:** simulation-only deposit slippage (#11) and redeem above idle cash (#12), with custody unchanged.
5. **Redeem:** a USDC redeem that drains 90% of idle cash, then 4 SELL fills that restore the reserve.
6. **Exit:** an in-kind exit of this run's remaining shares. The final investor shares and supply equal their starting values.

Journal and report: `backend/.contracts-testnet/e2e-week4-<vault>.json` and `.report.json`. The run is single-use.

- `--resume-empty` is allowed only when zero transactions were recorded.
- `--resume-confirmed` is allowed only for a STOPPED report whose recorded `deposit` / `redeem-drain-reserve` receipts are all SUCCESS. Each one is re-verified on chain (hash, source, ledger, method, arguments, return value) before anything else happens, the original snapshots are reused, and nothing is resent.
- In-kind or unresolved receipts are never resumed.

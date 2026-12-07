# SOW 2 — Planning

> **Status: planning.** Scope, budget and timeline are not approved yet. Fill in the sections below once the Statement of Work is agreed, and store the approved SOW verbatim as `docs/sow-2/sow.md`.

Previous milestone: [SOW 1 handover](../sow-1/README.md) (complete, archived).

## Scope

_TBD: objective, in-scope deliverables and explicit out-of-scope items._

## Deliverables

| #   | Deliverable | Budget | Evidence of completion |
| --- | ----------- | ------ | ---------------------- |
| 1   | _TBD_       |        |                        |

## Timeline

| Week | Planned work and expected output |
| ---- | -------------------------------- |
| 1    | _TBD_                            |

## Evidence

Keep this milestone self-contained so it can be archived the same way as SOW 1:

- Per-milestone write-ups go in `docs/sow-2/` and the handover becomes `docs/sow-2/README.md`.
- Public smoke/API reports go in `contracts/deployments/sow-2/`. The live manifest stays at `contracts/deployments/testnet.json` because the backend reads it.
- Screenshots go in `docs/sow-2/evidence/`.
- Living docs ([architecture](../architecture.md), [runbook](../runbook.md), package READMEs) describe the current system and must not be organised by week.

## Carry-over from SOW 1

Open items recorded in the SOW 1 [known limitations](../sow-1/README.md#known-limitations) and in the "Blockers, lessons and application to the next SOW" section of the [Proof of Work](../sow-1/proof-of-work.html):

- **Settlement and pricing.** SODAX had no Testnet venue, so the acceptance runs used inventory-backed mock fills and unsigned oracle inputs. Before any real-funds pilot, verify signed prices (real Pyth Lazer verifier, market-hours policy) and settlement against the intended providers, and plan an audit.
- **Share price at launch.** Reusing an almost empty vault left NAV/share near 433 USDC. A fresh vault with seeded supply would give investors a clearer starting price.
- **Keeper trigger attribution race.** A reserve check can see a redeem before its event is ingested, so the refill SELL legs are not found by `triggerTx=<redeem>`. Skip the reserve check until ingestion has covered the snapshot ledger. See the [Keeper README](../../backend/src/background/keeper/README.md#known-limitation-reserve-check-attribution).
- **User feedback.** SOW 1 observations were technical, not testimonials, and the tester walkthroughs (SOW 1 §7) are not in this repository. Schedule tester walkthroughs early and record whether users can distinguish a quote from a completed trade.
- **Not live-exercised in the UI:** wrong-network wallet, wallet rejection, backend-down tracker and light theme (covered only by mocked tests).

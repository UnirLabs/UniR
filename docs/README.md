# UniR documentation

> **TESTNET MOCK ONLY.** Unsigned Mock Pyth, issuer-controlled mock stocks and atomic Mock SODAX fills. Not audited; do not use real funds.

## Current system

These pages describe the system as it is now and are kept up to date.

| Page                                                                                  | Contents                                                                                |
| ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| [architecture.md](architecture.md)                                                    | Layers, components, end-to-end sequence, Testnet addresses, trust and safety boundaries |
| [runbook.md](runbook.md)                                                              | Prerequisites, starting the stack, deployment state, acceptance smokes, incidents       |
| [contracts/README.md](../contracts/README.md)                                         | Contract build, accounting and execution ABI                                            |
| [backend/README.md](../backend/README.md)                                             | API, background worker and scripts                                                      |
| [backend/src/scripts/contracts/README.md](../backend/src/scripts/contracts/README.md) | Testnet deploy, upgrade and smoke scripts and their safety rules                        |
| [frontend/README.md](../frontend/README.md)                                           | Investor app pages and the demo walkthrough                                             |

Hosted Testnet demo: [unir-stellar.vercel.app](https://unir-stellar.vercel.app/).

## Milestones

| Milestone                    | Period               | Status             | Entry point                        |
| ---------------------------- | -------------------- | ------------------ | ---------------------------------- |
| SOW 1 — 30-day Instaward MVP | 26 Oct – 24 Nov 2026 | Complete, archived | [sow-1/README.md](sow-1/README.md) |
| SOW 2                        | TBD                  | Planning           | [sow-2/README.md](sow-2/README.md) |

Each milestone folder is self-contained: the approved SOW (`sow.md`), weekly evidence, the handover (`README.md`) and screenshots. Its JSON smoke reports live in `contracts/deployments/sow-<n>/`. Once a milestone closes, its folder is frozen; only relative links may be updated.

# Week 1 frontend verification

Verified 2026-11-03 locally with Node.js 24 and pnpm 12.16.1. No transaction was signed or submitted.

## Automated

- `pnpm --filter @unir/frontend typecheck` — pass.
- `pnpm --filter @unir/frontend lint:ci` — pass.
- `pnpm --filter @unir/frontend build` — pass; public `/` and `/vault` generated.
- `pnpm --filter @unir/frontend knip` — pass, no unused files/dependencies/exports.
- `pnpm --filter @unir/frontend test` — 10 tests pass: encoder golden vector and bounds, bigint formatting, report consistency, unsigned RPC reads, wrong network/oracle, missing/archived data, response validation.
- Separate temporary parity check — browser encoder equals the backend encoder (24 parity/range checks).
- Root lockfile parses; backend/root importers and all retained dependency resolutions match the prior commit.

## Browser

- Public `/vault` loaded successfully with no NestJS backend running and no session; no requests to backend port 3000.
- Live Testnet reads showed four constituents at 25%, max price age 300 seconds, not paused.
- Observed at ledger 5530979: USDC cash 0.0000001, four balances of 0.0000001, total value 0.0000401 USDC, real supply 0, NAV/share **402 USDC** at fabricated $100 prices. The zero-supply/dust explanation is visible; these are not fixed expected future balances or a usable investment quote.
- Refresh uses only `getNetwork` and `simulateTransaction`. Injected RPC failure hid live NAV and basket values, retained historical proof, and recovered after a successful manual refresh.
- Desktop/mobile (1440/390 CSS pixels), light/dark appearance, mobile navigation and horizontal table scrolling checked; no page-width overflow.
- The deployed vault and first deposit links opened on Stellar Expert; the deposit showed Successful at ledger 5488195. All nine evidence hashes are checked against the committed smoke report by tests.
- Signed-out dashboard redirected to sign-in; wallet picker opened.
- A disposable local **read-only API fixture** with USER role verified Overview and Wallet access. Its public investor address returned 0 uIDX from the real Testnet RPC. The fixture server and browser session were removed afterwards.

## Remaining manual pre-demo check

**Real SEP-10 authentication was not tested end-to-end:** the NestJS backend was not running, and no wallet signature was requested. Start the backend with its services, sign in using the intended testnet wallet, and verify the account/trustline actions before a demo that includes them. The USER-role fixture is UI coverage, not evidence of real authentication.

No contracts, backend APIs, deployment journals, private keys or on-chain state were changed.

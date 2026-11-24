# UniR frontend

Follow the repository root AGENTS.md. This is the Next.js investor app, not an admin console.

- Organize domain code under src/features/<feature>/{api,hooks,schemas,components}.
- Reuse @/ui primitives, Zod response validation and TanStack Query hooks.
- /vault public reads work without wallet/sign-in (live NAV comes from the chain; NestJS history/activity are optional and degrade to empty states). The trading UI on /vault renders src/features/invest components; /portfolio shows the investor position; /invest redirects to /vault?action=deposit.
- Never sign/send transactions from vault reads. Signing code still lives only in src/features/invest: simulate first, record the hash before send, never resend an unknown outcome, keep the fee policy (≤2 XLM normal, 2–10 XLM explicit consent, >10 XLM refused).
- Varial is the renamed Freighter wallet; use the kit's VarialModule. Prices are test data; disclose via the Testnet `NetworkBadge`, not inline 'mock' labels.
- Keep chain quantities as bigint; use format-units rather than floating-point conversion.
- Only public configuration belongs in browser code. Never commit .env or keys.
- From the repo root run pnpm --filter @unir/frontend typecheck, lint:ci, build and knip.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

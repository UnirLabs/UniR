# Next.js Starter — A Modern Next.js 16 Boilerplate

A production-ready **Next.js 16** boilerplate designed for scalability, performance, and developer happiness.

> **Next.js Starter**

![Next.js](https://img.shields.io/badge/Next.js-000?logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React-20232A?logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-38B2AC?logo=tailwindcss&logoColor=white)
![TanStack Query](https://img.shields.io/badge/TanStack_Query-FF4154?logo=reactquery&logoColor=white)
![Zustand](https://img.shields.io/badge/Zustand-3B82F6?logo=react&logoColor=white)

## Features

- [Next.js 16](https://nextjs.org/) and [React 19](https://react.dev/) with App Router and concurrent rendering
- [TypeScript 5](https://www.typescriptlang.org/) for full type safety
- [Tailwind CSS v4](https://tailwindcss.com/) for scalable and fast styling
- [shadcn/ui](https://ui.shadcn.com/) components for fully accessible, customizable, and owned UI primitives
- [TanStack Query 5](https://tanstack.com/query/latest) for data fetching and caching
- [Zustand](https://zustand-demo.pmnd.rs) for lightweight global state management
- [Zod](https://zod.dev/) + [@t3-oss/env-nextjs](https://env.t3.gg) for runtime validation
- [Next Themes](https://github.com/pacocoursey/next-themes) for dynamic light/dark modes
- [Lucide](https://lucide.dev) icons and [Sonner](https://sonner.emilkowal.ski) for notifications
- [Google Analytics](https://analytics.google.com/) integration
- [ESLint 9](https://eslint.org/), [Prettier 3](https://prettier.io/), root-managed [Husky](https://github.com/typicode/husky), root-managed [lint-staged](https://github.com/okonet/lint-staged), and [Knip](https://knip.dev) for code quality
- SEO-ready with metadata, sitemap, and robots.txt generation
- **Error Handling**: Built-in `error.tsx` and `global-error.tsx` with graceful degradation
- **AI-ready**: `.cursor/rules` for LLM context and agent collaboration
- Bundler Analyzer
- Absolute Imports using `@` prefix
- Lighthouse Score: `100`

## Built with Kaide

Next.js Starter is designed and powered by [Kaide](https://github.com/omergulcicek/kaide), an AI-native architecture kit for modern React. The governance layer that ships with Next.js Starter—`.cursor/rules`, `docs/`, and `AGENTS.md`—is derived from Kaide and is included by default; no extra setup is required. For the upstream project, updates, or to use Kaide in other codebases, see the [Kaide repository](https://github.com/omergulcicek/kaide).

## AI-Ready Architecture

Next.js Starter is fully aligned with 2026 AI-driven development standards. It is built on [Kaide](https://github.com/omergulcicek/kaide) (see **Built with Kaide** above). So that AI agents (Cursor, Windsurf, etc.) can understand the project in seconds, it includes the following optimizations:

- **.cursor/rules**: Project-specific rules ensure that when coding with AI assistance, Next.js Starter's architectural conventions stay consistent.

## Stellar wallet authentication

The application uses Stellar SEP-10 challenge transactions instead of passwords or social login. Stellar Wallets Kit v2 supports wallet selection in the browser (including Freighter, xBull, Albedo, Lobstr, and Hana).

Sign-in flow:

1. Select a Stellar wallet on `/sign-in`.
2. Request a short-lived challenge from the API.
3. Sign the challenge XDR in the wallet.
4. Submit the signed XDR and store the JWT access/refresh session.

Set the public variables in `.env`:

```env
NEXT_PUBLIC_SITE_URL=http://localhost:3001
NEXT_PUBLIC_API_URL=http://localhost:3000
NEXT_PUBLIC_STELLAR_NETWORK=TESTNET
```

## Stellar wallet readiness

The shared wallet feature is available at `/dashboard/wallet`. After signing in with a Stellar wallet, it shows XLM and Circle testnet USDC balances, whether the account has an authorized USDC trustline, and links to Stellar Expert.

For a fresh testnet wallet:

1. Use **Fund with Friendbot** to create/fund the account.
2. Use **Add USDC trustline** and approve the transaction in the wallet.
3. Use the [Circle faucet](https://faucet.circle.com/) to receive testnet USDC.
4. Refresh the wallet page to see the USDC balance.

The reusable wallet hooks live in `src/features/wallet/`:

```tsx
const { data: network } = useStellarNetwork();
const { data: account } = useAccountStatus(walletAddress);
const addTrustline = useAddUsdcTrustline();
const signAndSubmit = useSignAndSubmit();

// Fetch an unsigned transaction, then let the connected wallet sign and submit it.
const unsigned = await addTrustline.mutateAsync();
await signAndSubmit.mutateAsync(unsigned);
```

`useSignAndSubmit` accepts `{ transaction, networkPassphrase }`, signs with the connected Stellar wallet, submits to `/v1/stellar/transactions`, shows a Stellar Expert link, and refreshes account readiness. Feature-specific flows such as UniR deposits or STEAI payments can reuse this layer without duplicating wallet or transaction handling.

## Getting Started

To run this project locally, follow the steps below.

### Requirements

- Node.js 24 and pnpm 12.16.1

### Installation

```bash
# From the UniR repository root
pnpm install
pnpm dev:frontend
```

Open http://localhost:3001 in your browser. Workspace-wide setup and commands are documented in the root `README.md`.

### Environment Variables

The project uses some variables validated at runtime. Create a `.env` file in the root and define at least the following:

```env
NEXT_PUBLIC_SITE_URL=http://localhost:3001
NEXT_PUBLIC_API_URL=http://localhost:3000
NEXT_PUBLIC_GA_ID=G-XXXXXXXXXX
NEXT_PUBLIC_STELLAR_NETWORK=TESTNET
```

The variable schema is defined in `src/env.ts`.

## Customization

You can quickly tailor the Next.js Boilerplate to your needs by searching the project for `FIXME:` tags.

- `.env`: runtime environment variables
- `src/env.ts`: environment variables schema (required/optional fields)
- `src/app/robots.ts`: Robots.txt configuration for search engines
- `src/app/sitemap.ts`: Dynamic sitemap generation for SEO
- `src/config/site.config.ts`: site name, description, URL, social accounts, locale
- `src/config/seo.config.ts`: Metadata-based SEO settings (title, description, Open Graph, Twitter)
- `src/lib/api.ts`: Axios instance and request helpers based on `NEXT_PUBLIC_API_URL`

## Project structure

```
├── public/                             # Public assets (static files)
├── src/
│   ├── app/                            # App Router
│   ├── assets/                         # Static and vector assets
│   ├── components/                     # UI and shared components
│   │   ├── icons                       # Svg icons
│   │   ├── layout                      # Page structure (header, footer, sidebar)
│   │   ├── shared                      # Shared domain components
│   │   └── ui                          # Atomic and reusable UI elements
│   ├── config/                         # Site and SEO configurations
│   ├── constants/                      # Global constants (date, etc.)
│   ├── features/                       # Feature-based modules
│   ├── hooks/                          # Custom React hooks
│   ├── lib/                            # Utilities and API layer
│   ├── providers/                      # App-wide providers (Theme, Query)
│   ├── schemas/                        # Zod validation schemas
│   ├── stores/                         # Application-wide state management
│   ├── styles/                         # Base styling and Tailwind setup
│   ├── types/                          # TypeScript types and interfaces
│   └── env.ts                          # Environment validation
├── .prettierrc                         # Prettier setup with Tailwind and import sorting
├── next.config.ts                      # Next.js configuration
└── tsconfig.json                       # TypeScript configuration
```

## Tips & Recommendations

- **Cursor rules (for Cursor users)**: This repository centralizes AI/editor collaboration rules in `.cursor/rules`. Keep rules aligned with the conventions in this README (naming, structure, types, a11y, styling).

- **Cookies (server-side)**: Use Next.js App Router APIs for cookies.
  - `cookies()` from `next/headers` (read/write in server components/actions)
  - `NextResponse.cookies.set` in route handlers/middleware
  - Docs: `https://nextjs.org/docs/app/api-reference/functions/cookies`

- **Helpers (formatting & slug)**:
  - Date formatting: `src/lib/date.ts`
  - Slug generation: `@sindresorhus/slugify`

- **Useful hooks (`usehooks-ts`)**: Recommended utilities for common needs
  - `useLocalStorage`, `useSessionStorage`
  - `useMediaQuery`
  - `useDebounceValue`
  - `useOnClickOutside`
  - `useCopyToClipboard`

### Imports & Aliases

- Prefer short aliases with barrel exports for consistency and readability:
  - `@/ui`, `@/hooks`, `@/data`, `@/schemas`, `@/layout`
- Example:

```ts
import { useUsers } from "@/hooks";

import { Button } from "@/ui";
```

- Longer forms like `@/components/ui` are supported but the short aliases above are recommended.

## Naming Conventions

The following naming conventions are recommended for the project.

| Type                               | Example              | Style                         |
| ---------------------------------- | -------------------- | ----------------------------- |
| Folders & base files               | `query-client.ts`    | kebab-case                    |
| Components (widgets/layouts/pages) | `UserList.tsx`       | PascalCase                    |
| UI elements                        | `button.tsx`         | kebab-case                    |
| Helper / util files                | `format-currency.ts` | kebab-case                    |
| Hook files                         | `use-users.ts`       | kebab-case (prefix `use-`)    |
| Hook functions                     | `useUsers`           | camelCase (prefix `use`)      |
| Data files                         | `user.data.ts`       | kebab-case                    |
| Store files                        | `counter.store.ts`   | kebab-case                    |
| Icons                              | `ReactIcon`          | PascalCase (suffix `Icon`)    |
| Types & interfaces                 | `User`, `SiteConfig` | PascalCase (no `Type` suffix) |
| Type files                         | `user.types.ts`      | kebab-case                    |

## Useful commands

### Development

- `pnpm --filter @unir/frontend dev`: starts the development server
- `pnpm --filter @unir/frontend build`: production build
- `pnpm --filter @unir/frontend start`: starts the production server
- `pnpm --filter @unir/frontend clean`: cleans the `.next` directory

### Code quality and validation

- `pnpm --filter @unir/frontend lint:ci`: runs lint in CI mode and checks formatting
- `pnpm --filter @unir/frontend lint:fix`: auto-fixes lint issues and formats
- `pnpm --filter @unir/frontend format`: formats with Prettier
- `pnpm --filter @unir/frontend format:check`: checks formatting
- `pnpm --filter @unir/frontend typecheck`: verifies type safety
- `pnpm --filter @unir/frontend knip`: analyzes unused dependencies and files

### Git hooks

- `pnpm prepare` from the repository root sets up the shared git hooks via Husky

### Bundle Analyzer

To analyze build outputs:

- `pnpm --filter @unir/frontend analyze`: analyzes bundle sizes and opens the report

### Conventional Commits

This project enforces the Conventional Commits specification. All commit messages must follow the standard. You can use the interactive CLI:

```bash
pnpm commit
```

Benefits include automatic release notes and semantic versioning based on commit types.

---

Created by [UnirLabs](https://github.com/UnirLabs)

> If you find this project useful, please consider giving it a ⭐. Issues and PRs are welcome.

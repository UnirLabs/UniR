---
root: false
targets:
  - "*"
description: Next.js 16 App Router Standards & Constraints
globs:
  - src/app/**/{page,layout,loading,error,not-found}.tsx
cursor:
  alwaysApply: false
  description: Next.js 16 App Router Standards & Constraints
---

# Next.js 16 App Router Constitution

## Constraints

- **Server-First Architecture:** All components in `src/app` MUST be Server Components (RSC) by default.
- **Client Component Usage:** The `"use client"` directive is strictly limited to leaf-node components that require interactivity (hooks, events) or Browser APIs.
- **Feature Delegation:** `src/app` is strictly for routing/layout. All business logic, UI components, and domain hooks MUST reside in `src/features`.
- **Server Actions:** All mutations MUST use Server Actions defined in dedicated `actions.ts` files within `src/features`. Actions MUST call the API layer only; direct database access inside actions is forbidden.
- **Metadata:** SEO metadata MUST be defined using the Metadata API in `page.tsx` or `layout.tsx`.
- **Streaming:** Use `loading.tsx` for route-level async states. Use `<Suspense>` for granular feature-level hydration.
- **CSRF Protection:** Verify Origin/Referer headers in Server Actions. Use `action.bind` to lock sensitive IDs on the server-side.
- **Secret Isolation:** Use the `server-only` package in API and database files to prevent accidental leakage to the client.

## Route Registration Protocol

Creating a `page.tsx` is NOT enough. A new page or route is incomplete until it is reachable through navigation. Whenever you add a new route segment under `src/app`, you MUST explore the surrounding navigation surfaces and wire the route into the correct one BEFORE considering the task done.

1. **Register the path (SSOT):** Add the new path to `src/config/routes.config.ts` (`ROUTES`). Never hardcode path strings in components or `Link` `href`s; always reference `ROUTES`.
2. **Explore navigation surfaces:** Inspect the relevant containers for the route's segment group and determine the correct insertion point:
   - Dashboard routes (`src/app/(dashboard)`): `src/features/dashboard/components/dashboard-sidebar/DashboardSidebar.tsx` (`navigationItems`).
   - Marketing/public routes (`src/app/(marketing)`): the marketing `layout.tsx` and `src/features/landing` navbar/header components.
   - Also check for breadcrumbs, mobile navs (e.g. `library-mobile-nav.tsx`), and contextual sidebars that list sibling routes.
3. **Wire the entry:** Add the nav item referencing `ROUTES`, with a tree-shakable `lucide-react` icon and an `aria-label`/visible label, matching the existing item shape and ordering.
4. **Decide visibility deliberately:** If a route is intentionally NOT in primary navigation (detail pages, `new`/`edit` flows, deep-linked views), state that decision explicitly rather than silently skipping registration. Detail/CRUD sub-routes are typically reached via parent-list actions, not the sidebar.
5. **Verify active state:** Ensure the nav highlight logic (`usePathname`) resolves correctly for the new path, including nested segments.

## Bans

- **Inline Server Actions:** Defining Server Actions inside components or pages is FORBIDDEN.
- **Client-Side Data Fetching in Effects:** Using `useEffect` for data fetching is FORBIDDEN. Use TanStack Query or RSC.
- **Logic in Route Files:** Implementing complex logic directly in `page.tsx` or `layout.tsx` is FORBIDDEN.
- **Manual Head Management:** Using `head.tsx` or manual `<meta>` tags is FORBIDDEN.
- **"use client" at Root:** Marking `page.tsx` or `layout.tsx` as `"use client"` is FORBIDDEN. Wrap interactive logic in feature components instead.
- **Raw Serialization:** Forbidden to pass raw database models or sensitive user data directly from RSC to Client Components.
- **Orphan Routes:** Adding a `page.tsx` without registering its path in `ROUTES` and wiring it into the relevant navigation surface (or explicitly justifying its exclusion) is FORBIDDEN. See the Route Registration Protocol.
- **Hardcoded Paths:** Forbidden to hardcode route strings in `Link`/`href`/redirects. Reference `src/config/routes.config.ts`.

## Correct Implementation

<example>
// src/app/dashboard/page.tsx
import { DashboardFeature } from "@/features/dashboard";
import { getDashboardData } from "@/features/dashboard/api";

export async function generateMetadata() {
return { title: "Dashboard" };
}

export default async function DashboardPage() {
const data = await getDashboardData();

return (

<main>
<DashboardFeature initialData={data} />
</main>
);
}
</example>

<example>
// src/features/auth/actions/login.ts
"use server";

import { loginSchema } from "@/features/auth/schemas/login-schema";
import { api } from "@/lib/api";

export async function loginAction(formData: FormData) {
const validated = loginSchema.parse(Object.fromEntries(formData));
return await api.post("/auth/login", validated);
}
</example>

## Incorrect Implementation

<incorrect-example>
// BAN: "use client" on page level and useEffect fetching
"use client";

export default function Page() {
const [data, setData] = useState(null);
useEffect(() => {
fetch("/api/data").then(res => res.json()).then(setData);
}, []);

return <div>{data?.name}</div>;
}
</incorrect-example>

<incorrect-example>
// BAN: Inline server action
export default function Form() {
  async function handle() {
    "use server";
    // database call
  }
  return <form action={handle}>...</form>;
}
</incorrect-example>

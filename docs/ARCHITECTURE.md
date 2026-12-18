# Architecture

MemberFlow is a multi-tenant membership platform. One web application serves staff (owners and admins) and members. A desktop companion reuses the same backend.

```
                ┌──────────────────────────────┐
 Browser ──────▶│ Next.js 16 (App Router)      │
                │  src/proxy.ts   session/auth │──── publishable key ───┐
                │  Server Components (RLS)     │                        ▼
                │  Server Actions (Zod + RPC)  │                 ┌─────────────┐
                │  /api/members/export (CSV)   │                 │  Supabase   │
                │  /api/stripe/webhook ────────┼── secret key ──▶│  Postgres   │
                └──────────────┬───────────────┘   (webhook,     │  Auth, RLS  │
                               │                    price link)  └─────▲───────┘
                               │ Checkout / Portal / Prices             │
                               ▼                                        │ publishable key
                         ┌──────────┐   signed webhooks                 │ (user JWT, RLS)
                         │  Stripe  │─────────▶ /api/stripe/webhook     │
                         └──────────┘                            ┌──────┴────────┐
                                                                 │ Tauri desktop │
                                                                 │ bundled React │
                                                                 │ + Rust cmds   │
                                                                 └───────────────┘
```

## Principles

1. **The database is the authority.** Every tenant rule lives in Postgres: RLS policies, column grants, composite tenant foreign keys, and `SECURITY DEFINER` RPCs that re-check the caller's role. The UI hides controls for convenience only; it never enforces security.
2. **Users act through RLS.** Server Components and Server Actions use the user's session with the publishable key. The service-role key is used in exactly two places: the Stripe webhook (`apply_stripe_sync`) and owner-only Stripe price linking (after an RLS-checked owner lookup). Both are `server-only`.
3. **Stripe is the source of truth for paid state.** Checkout success pages never grant access. Access changes only when a signature-verified webhook arrives. The webhook re-fetches the object from Stripe and applies it in one SQL transaction.
4. **Fail closed and say so.** When Stripe or Supabase keys are placeholders, billing controls are labelled unavailable and the webhook returns 503. Nothing reports success it didn't achieve.

## Request flow

- **`src/proxy.ts`** (Next 16's replacement for middleware) refreshes the Supabase session cookie and verifies the JWT with `getClaims()`. It redirects anonymous users away from protected routes (`/login?next=…`) and returns JSON 401 for protected `/api/*` routes.
- **Layouts and pages** call `requireUser` / `requireOrg` / `requireStaff` / `requireOwner` from `src/lib/auth.ts`. The current organization comes from the `mf_org` cookie, honoured only if the user is an active member of that organization. If not, the user's first organization is used, or they are sent to `/onboarding`.
- **Mutations** are Server Actions in `src/server/*`. Each one validates input with Zod (`src/lib/validation.ts`), authorizes, then calls a Postgres RPC or an RLS-guarded write. Results use a typed `ActionResult` and map database errors to safe messages (`src/lib/errors.ts`).

## Modules

| Path | Responsibility |
| --- | --- |
| `src/lib/auth.ts` | Session, organization context and role guards |
| `src/lib/validation.ts` | Shared Zod schemas (web and desktop) |
| `src/lib/analytics.ts` | Pure functions: MRR, growth, revenue, plan distribution |
| `src/lib/stripe/webhook.ts` | Stripe-event to DB-payload mapping, and outcome-to-HTTP-status mapping (unit-tested with injected deps) |
| `src/lib/stripe/entitlements.ts` | Subscription status → membership status / access |
| `src/lib/csv.ts` | CSV with formula-injection escaping |
| `src/server/*` | Server Actions grouped by domain |
| `supabase/migrations/*` | Schema, security, RPCs, Stripe sync, demo reset |
| `desktop/` | Bundled Vite + React UI for the Tauri shell |
| `src-tauri/` | Rust commands: CSV export, preferences, notifications |

## Desktop companion

The Tauri window loads a **bundled local frontend** (`desktop/dist`), never the hosted site, so native capabilities are never exposed to remote content. The desktop UI authenticates against Supabase with the publishable key. The session is held **in memory only**, so the app asks for sign-in at every start, and all reads go through the same RLS policies as the web app. Rust exposes four validated commands, each granted individually in `src-tauri/capabilities/default.json`; there is no filesystem, shell or HTTP plugin.

## Notable decisions

| Decision | Reason |
| --- | --- |
| `cacheComponents` disabled | Nearly every page depends on the session and cookies. Using it would mean wrapping all data access in Suspense with no caching benefit. Revisit for the marketing pages. |
| Invitations show a copyable link; no email delivery | Sending email would need a third-party provider and credentials. The token is shown once and only its SHA-256 hash is stored. |
| Members table is client-side (TanStack Table), capped at 2,000 rows | Instant search and sort for small organizations. Beyond the cap the page shows a warning; server-side pagination is the next step. |
| `fetchAll` pages every report and export query | PostgREST silently truncates responses at `max_rows` (1,000 by default), even with `.limit()`. Dashboard aggregates (≤50k rows per table), the member list and CSV exports (≤10k; over that returns 413, never a partial file) page with `.range()` over a unique order and flag truncation. |
| In-memory rate limiter | No Redis or KV is provisioned. It limits per instance only, which is documented in `src/lib/rate-limit.ts` and SECURITY.md. |
| Hand-written `database.types.ts` | Docker isn't available to run `supabase gen types`. The file follows the generated format; regenerate it with `npm run db:types`. |
| DB tests run on PGlite | Docker is unavailable. PGlite runs the real migrations, grants and policies with a minimal `auth` shim. It isn't a substitute for a final run against Supabase. |

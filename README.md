# MemberFlow

Membership and business management for small gyms, clubs and studios. It is multi-tenant, role-based, with Stripe subscriptions and a Tauri desktop companion.

> **Portfolio project.** All organizations, people and figures are fictional. It isn't deployed yet, so there is no live demo URL. Screenshots will be added only from a real running deployment.

**Stack:** Next.js 16 (App Router) · React 19 · TypeScript (strict) · Tailwind CSS 4 · shadcn/ui (Base UI) · Supabase (Postgres, Auth, RLS) · Stripe (Checkout, Billing, Customer Portal, Webhooks) · Tauri 2 / Rust · Zod · React Hook Form · TanStack Table · Recharts · Vitest · PGlite · Playwright · GitHub Actions · Vercel

## Features

- **Organizations and roles:**
  - Owner, admin and member roles; invitations (single-use, expiring, hashed tokens); tenant switcher.
  - The last-owner guard and role escalation rules are enforced in Postgres.
- **Members:** searchable, sortable, paginated table; detail pages; private staff notes; suspend or remove; manual memberships; CSV export.
- **Plans and billing:**
  - Plans are linked to verified Stripe test prices. Members subscribe through Stripe Checkout and manage billing in the Customer Portal.
  - Webhooks sync subscriptions, invoices and payments atomically.
- **Dashboard:** members, active and expired memberships, MRR (yearly normalised, demo data labelled), plus growth, revenue and plan distribution charts with table views.
- **Announcements and audit log:** staff publish, members read. Every privileged action is audited (append-only).
- **Member portal:** membership, plans, billing history, announcements, account.
- **Desktop companion:** bundled React UI with Rust commands for CSV export (native save dialog), preferences and notifications. Least-privilege capabilities.

## Quick start (local)

Requirements: Node 22+ (developed on 24). Docker is needed for local Supabase, and Rust for the desktop app.

```bash
npm install
cp .env.example .env.local     # fill in local values (see below)
npm run db:start               # local Supabase via Docker; prints URL and keys
npm run dev                    # http://localhost:3000
```

- **Optional demo data:** `SEED_DEMO_PASSWORD=<choose> npm run db:seed`. This creates owner@, admin@ and member@demo.memberflow.example plus 15 members.
- **Optional Stripe test mode:** add the `sk_test_…` and `whsec_…` keys, then run `stripe listen --forward-to localhost:3000/api/stripe/webhook`.

With placeholder keys the app still runs, but features that need a missing integration are labelled **unavailable**. They never fake success.

## Scripts

| Script | Purpose |
| --- | --- |
| `dev` / `build` / `start` | Next.js |
| `lint` / `typecheck` | ESLint / `next typegen && tsc --noEmit` |
| `test` | Vitest: unit tests plus database tests (real migrations on PGlite) |
| `test:e2e` | Playwright (starts the dev server) |
| `db:start` / `db:reset` / `db:types` | Local Supabase / re-apply migrations / generate types |
| `db:seed` / `db:seed:reset` | Fictional demo tenant via the Auth Admin API |
| `desktop:dev` / `desktop:build` | Desktop frontend (Vite) |
| `tauri dev` / `tauri build` | Desktop app (requires Rust) |

## Repository layout

```
src/app/            Routes: (marketing), (auth), (app) staff + portal, api/, auth/
src/server/         Server Actions (Zod-validated, authorized)
src/lib/            auth, validation, analytics, csv, stripe/, supabase/
src/proxy.ts        Session refresh + auth gate (Next 16 "proxy")
supabase/           config + migrations (schema, RLS, RPCs, Stripe sync, demo reset)
desktop/            Bundled Vite/React UI for the Tauri window
src-tauri/          Rust: commands, capabilities, tests
scripts/            seed-demo.ts
tests/              unit/, db/ (PGlite), e2e/ (Playwright)
docs/               Architecture, database, security, API, deployment, case study
```

## Documentation

[Architecture](docs/ARCHITECTURE.md) · [Database](docs/DATABASE.md) · [Security](docs/SECURITY.md) · [API](docs/API.md) · [Deployment](docs/DEPLOYMENT.md) · [Case study](docs/PROJECT_CASE_STUDY.md) · [Tasks and test log](TASKS.md)

## Verification status

Lint, typecheck, Vitest (unit and PGlite DB), production build, desktop frontend build and Playwright pass locally and in GitHub Actions. The Rust crate passes `cargo fmt`, `clippy -D warnings` and `cargo test` in CI. Exact commands and results are in [TASKS.md](TASKS.md#test-log). **Not yet verified:** running the desktop app (`tauri dev/build`), and tests against a real Supabase instance or Stripe account.

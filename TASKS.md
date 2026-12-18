# MemberFlow — Implementation Tasks

Status key: `[x]` done and verified · `[~]` implemented, verification blocked (reason given) · `[ ]` not started

Environment constraints, re-checked 2026-12-18:
- **Docker:** not installed, so local Supabase (`supabase start`) and `supabase gen types` can't run.
- **Rust:** not installed locally. `cargo fmt/clippy/test` run in GitHub Actions (passing since commit f3e82a8). `tauri dev/build` has not been run.
- **Credentials:** no real Supabase project or Stripe test account. `.env.local` holds fake placeholder keys.
- **Mitigation:** migrations and RLS are executed in tests against **PGlite** (Postgres in WASM) with a minimal Supabase `auth` shim (see `tests/db/`). This exercises real SQL, constraints, grants and policies. It doesn't replace a final run against Supabase.

## Phase 1 — Repository setup and stack scaffold
- [x] Next.js 16 App Router, React 19, TS strict (+ `noUncheckedIndexedAccess`), Tailwind 4, shadcn/ui (Base UI)
- [x] Supabase browser/server/admin clients, `src/proxy.ts` session refresh + auth gate
- [x] Zod env validation (`src/lib/env.ts`), lazy server-only Stripe client
- [x] Vitest + Playwright configs and smoke tests; GitHub Actions (web + Rust jobs)
- [x] Tauri 2 shell scaffold (`src-tauri/`)

## Phase 2A — Schema, RLS, auth, invitations, tenant switching
- [x] Migration: enums, tables, composite tenant FKs, checks, indexes, `updated_at` triggers
- [x] Migration: profile auto-provisioning from `auth.users` (incl. email sync)
- [x] Migration: `private` helper functions, RLS policies on every table, column grants, `member_notes` split from member rows
- [x] Migration: RPCs — organizations, invitations, roles, status, removal, notes, memberships; audit triggers
- [x] Hand-written `database.types.ts` in `supabase gen types` format — [~] regenerate once Docker is available
- [x] PGlite DB tests: anon/member/admin/owner/cross-tenant, escalation, invitations, last owner, cross-tenant FKs, privileged columns
- [x] Auth pages: sign up, email confirmation (`/auth/confirm`, `/auth/callback`), login, logout, forgot/reset password
- [x] Onboarding (create organization) and invitation acceptance page
- [x] Current-organization resolution (cookie validated against membership) + switcher
- [x] Rate limiting for auth/invite actions (in-memory; limitation documented)

## Phase 2B — Member management, plans, portal, public pages
- [x] App shell with role-aware navigation, mobile nav, light/dark mode
- [x] Members: TanStack table (search, filter, sort, pagination), invite, detail, notes, status, roles (owner), remove with confirmation
- [x] Membership RPCs (blocked while a paid Stripe subscription governs)
- [x] Plans CRUD (staff), Stripe price linking verified server-side (owner)
- [x] CSV export (staff-only, formula-escaped, no private notes, paged past `max_rows`, 413 instead of partial file)
- [x] Member portal: overview, plans, billing (invoices/payments), announcements, account
- [x] Public pages: landing, features, pricing (illustrative), FAQ, demo legal pages

## Phase 3 — Stripe test billing
- [x] `billing_customers` mapping with idempotent customer creation
- [x] Checkout server action (DB-resolved price, duplicate guard in DB and Stripe, price re-verified)
- [x] Customer Portal server action
- [x] Webhook route: raw-body signature verification, claim/idempotency, re-fetch verified state
- [x] Atomic `apply_stripe_sync` (ownership validation, stale-snapshot handling, processed marker in same transaction)
- [x] Tests: signature (valid/tampered/wrong secret/stale), duplicate, in-progress, retry after failure, out-of-order, ownership mismatch, unauthorized checkout
- [x] Live keys refused (`sk_live_` → billing disabled, explained in settings)
- [~] End-to-end with a real Stripe test account — blocked: no Stripe credentials

## Phase 4 — Analytics, announcements, audit, polish
- [x] Pure analytics module + unit tests
- [x] Dashboard (Recharts, 3/6/12-month filter, table views, seeded vs Stripe labelled, paged aggregates with truncation warning)
- [x] Announcements CRUD + publish/unpublish; member view
- [x] Audit log viewer (paged)
- [x] Loading / empty / error states, responsive navigation

## Phase 5 — Tauri/Rust desktop companion
- [x] Bundled Vite + React frontend (`desktop/`), publishable key only (secret keys rejected), in-memory session
- [x] Views: sign-in, dashboard, member directory (search, paging, export), my membership, activity, preferences
- [x] Rust commands: `export_members_csv` (validation + formula escaping + native save dialog), `get/set_preferences` (validated, atomic JSON), `notify`
- [x] Least-privilege capability (4 app commands + core only), strict CSP
- [x] Rust unit tests written (CSV, file names, preferences)
- [x] Desktop frontend build + unit tests (export mapping, config key guard) passing
- [x] `cargo fmt --check`, `cargo clippy --all-targets -D warnings`, `cargo test` — passing in GitHub Actions (Ubuntu)
- [~] `tauri dev` / `tauri build` and manual smoke test on Windows/macOS — not run: needs a local Rust toolchain

## Phase 6 — Security review, tests, docs, deployment prep
- [x] Demo seed script (`scripts/seed-demo.ts`): Auth Admin API, password from env, remote-guard, fictional, idempotent, `--reset` via `reset_demo_organization`
- [~] Seed script execution — blocked: needs a running Supabase (typechecked against DB types; guard paths executed)
- [x] Demo reset migration with private purge registry (+ DB test with full data graph)
- [x] Security review (see docs/SECURITY.md checklist); fixed: live-key acceptance, PostgREST `max_rows` truncation, demo purge cascade
- [x] Playwright: public pages, validation, access control, invite token preservation, headers (28 tests)
- [x] docs/: ARCHITECTURE, DATABASE, SECURITY, API, DEPLOYMENT, PROJECT_CASE_STUDY; README rewritten
- [x] CI: web job adds desktop frontend build; desktop job builds frontend before cargo
- [x] Local Supabase config: site URL/redirects for localhost, email confirmations on, SQL seed off
- [~] Deployment — blocked: needs Supabase project, Stripe test keys and Vercel authorization from the owner
- [ ] Screenshots — only after a real deployment exists

## Remaining blockers
1. **Docker:** run `npm run db:start`, `npm run db:types`, and re-run the security suite against a real local Supabase stack.
2. **Rust (local):** CI already compiles and tests the crate. Install stable Rust locally to run `npm run tauri dev` and do a manual smoke test of export, preferences and notifications.
3. **Credentials (owner action):** a Supabase project, Stripe test keys and a webhook secret in `.env.local` / Vercel env. Never paste them into chat.
4. **Authorization (owner action):** git commits/push, and deployment to Vercel.

## Test log
All commands run on Windows 11, Node 24.16, in the repo root. "Passed" means actually executed.

### 2026-12-18 — end of Phases 2A–4
| Command | Result |
| --- | --- |
| `npm run lint` | passed (0 problems) |
| `npm run typecheck` | passed |
| `npx vitest run` | passed: 7 files, 119 tests (unit + PGlite DB) |
| `npm run build` | passed (32 routes) |
| `npx playwright test` | first run failed (auth pages lacked a heading role); fixed with `<h1>` titles; rerun 28 passed |

### 2026-12-18 — end of Phases 5–6
| Command | Result |
| --- | --- |
| `npm run lint` | passed (0 problems) |
| `npm run typecheck` | passed (includes `scripts/seed-demo.ts` against DB types) |
| `npx vitest run` | passed: 12 files, 141 tests (incl. checkout authorization, desktop mapping, integrations, `fetchAll`, demo reset) |
| `npm run desktop:build` | passed (tsc + vite) |
| `npm run build` | passed |
| `npx playwright test` | passed: 28 tests |
| `npm run db:seed` (placeholder env) | refused as designed: "set … a real SUPABASE_SECRET_KEY" |
| seed with remote URL, no `SEED_ALLOW_REMOTE` | refused as designed |
| secret-prefix scan of `.next/static`, `desktop/dist` | no key material (two `sb_secret_` guard literals in desktop bundle) |
| demo-reset DB test | first run failed (audit trigger FK during cascade); fixed via private purge registry; passed |
| `cargo test` / `tauri build` | **not run locally** — Rust not installed (see CI below) |
| DB tests against real Supabase | **not run** — Docker not installed |

### 2026-12-18 — GitHub Actions (pull request into `master`)
| Run | Result |
| --- | --- |
| commit 35381f2 / 7c98f73 | web passed; desktop failed at `cargo fmt --check` (Rust written without a local rustfmt) |
| commit f3e82a8 (rustfmt output applied, clippy `field_reassign_with_default` fixed) | **web passed, desktop passed** (`cargo fmt --check`, `clippy -D warnings`, `cargo test`) — https://github.com/aman-khan9/Memberflow/actions/runs/50298680329 |

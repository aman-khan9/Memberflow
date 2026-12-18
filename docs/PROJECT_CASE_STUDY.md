# MemberFlow: project case study

> MemberFlow is a portfolio project. Every organization, person and figure in it is fictional, and it has no real client and no real users. It has not been deployed, so no live URL or production metrics exist.

## The problem

Small gyms, clubs and studios often run membership on spreadsheets plus a payment link. That makes it hard to answer basic questions: who is paid up, who has lapsed, what recurring revenue looks like. Staff and members also need different views of the same data. MemberFlow explores what a small, secure, multi-tenant SaaS for this needs to get right.

## What was built

- **Multi-tenant web app** (Next.js 16, React 19, Supabase).
  - Organizations with owner, admin and member roles, invitations and tenant switching.
  - Member management, membership plans and announcements.
  - An audit log and an analytics dashboard.
- **Member portal:** membership status, plan selection via Stripe Checkout, invoices and payments, the Stripe Customer Portal, announcements and profile.
- **Stripe test-mode billing:** a webhook pipeline that is idempotent, safe under out-of-order delivery, validates ownership, and applies changes to subscriptions, memberships, invoices and payments in one SQL transaction.
- **Desktop companion** (Tauri 2 and Rust).
  - A bundled React UI over the same RLS-protected backend.
  - Rust commands for CSV export through a native save dialog, validated local preferences, and native notifications.
- **Security-first database:** RLS on every table, column-level grants, composite tenant foreign keys, and `SECURITY DEFINER` RPCs for every privileged transition.

## Interesting problems

**1. Where does authorization live?** Two options were considered: checking roles in Server Actions, or encoding them in Postgres. The database won. Policies and RPCs re-check the caller's role, the UI hides controls only as a convenience, and server code uses the service-role key in exactly two narrowly scoped places. A test suite impersonates each role against the real migrations to prove it, and a mutation check confirmed the suite fails when a policy is weakened.

**2. Payments that can't be faked.** The checkout success page grants nothing. Access changes only when a signed webhook arrives. Its subscription is re-fetched from Stripe, checked against the organization's customer mapping and plan, and applied atomically together with the "processed" marker. That makes retries safe, duplicates no-ops, and stale (older) snapshots ignorable.

**3. Manual and paid memberships coexisting.** Staff can grant memberships by hand, such as comps or cash payments, but a paid subscription must win and must not be overridden by mistake. A manual membership is superseded when a paid subscription starts. Manual edits and member removal are blocked while a paid subscription governs the member.

**4. Testing a database without Docker.** The development machine had no Docker, so migrations, grants and RLS were tested on PGlite (Postgres compiled to WASM) with a small Supabase `auth` shim. That gives fast, real SQL execution. It is not a substitute for a final run on Supabase, and the docs say so.

**5. Honest analytics.** MRR counts active and past-due subscriptions and normalises yearly plans to monthly. Seeded demo revenue is stored with `source = 'seed'` and shown separately, so demo numbers are never presented as Stripe revenue.

## Trade-offs and scope cuts

| Cut / compromise | Why | Next step |
| --- | --- | --- |
| Invite links are shown instead of emailed | No email provider credentials | Resend or Postmark with a server-side template |
| In-memory rate limiting | No shared KV provisioned | Upstash Redis |
| Client-side member table (≤2,000 rows) | Simple, instant UX for small organizations | Server pagination and search over `member_directory` |
| Desktop session not persisted | No plaintext token storage | OS keychain via the `keyring` crate |
| Single currency per organization | Keeps MRR and pricing coherent | Per-currency reporting |
| Hand-written DB types | No Docker for `supabase gen types` | Regenerate in CI against a local stack |

## Verification (actual results, 2026-12-18)

See `TASKS.md` → *Test log* for the commands. In summary:

- ESLint: clean. TypeScript (`next typegen && tsc`, strict + `noUncheckedIndexedAccess`): clean.
- Vitest: unit tests plus PGlite database tests all passing (counts in the test log).
- `next build`: succeeds. Desktop `vite build`: succeeds.
- Playwright (Chromium, against the dev server with placeholder keys): 28 passed. These cover public pages, validation, access-control redirects and security headers. Signed-in flows are not covered by E2E, because they need a real Supabase instance.
- GitHub Actions: web and desktop jobs pass. The desktop job runs `cargo fmt --check`, `clippy -D warnings` and `cargo test`. The first CI run failed formatting, because the Rust was written without a local toolchain; it was fixed from the CI diff.
- **Not executed:** running the desktop app (`tauri dev/build`); tests against real Supabase or Stripe (no credentials).

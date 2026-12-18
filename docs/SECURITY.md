# Security

## Threat model (summary)

| Threat | Control |
| --- | --- |
| Cross-tenant data access | RLS on every table, composite tenant FKs, role helpers. Covered by 40+ PGlite tests that impersonate anon, member, admin, owner and cross-tenant users |
| Privilege escalation (member → admin, admin → owner) | Column-level grants. Role changes only through owner-only RPCs, with a last-owner guard. Admins can invite only members |
| Forged payment success | Access is granted only by signature-verified webhooks. Stripe objects are re-fetched. The success page grants nothing |
| Webhook replay / duplicates / reordering | `webhook_events` claim with locking. Idempotent upserts. Stale snapshots are ignored |
| Tampered checkout | Price and plan are resolved in the DB from the plan ID. Ownership metadata is set server-side. The webhook validates the customer mapping and plan ownership again |
| Service-role key leak | Used only in `server-only` modules, never under `NEXT_PUBLIC_`. Build output is scanned for secret prefixes. The desktop config rejects secret keys |
| Invitation token theft | 256-bit random token, only its SHA-256 hash stored. Single use, expiring. Email must match a verified address |
| CSV/formula injection | Cells starting with `= + - @ \t \r` are prefixed with `'` (web: `src/lib/csv.ts`; desktop: Rust `csv_export.rs`). Staff-only export with no private notes |
| Open redirect | `safeRedirect` allows only same-origin relative paths |
| Account enumeration | Sign-up and password reset give identical responses whether or not the account exists |
| Brute force | Auth and invite actions are rate-limited (see limitation below), and Supabase Auth has its own limits |
| Clickjacking / sniffing | `X-Frame-Options: DENY`, `nosniff`, HSTS, strict `Referrer-Policy` and `Permissions-Policy` on all routes |
| Desktop native abuse | The bundled frontend only (no remote origin). Four individually granted commands. No fs, shell or http plugins. Strict CSP. Input validated in Rust. Files written only to a path the user picks in a dialog |
| Token theft on desktop | The session is kept in memory only, never written to disk or localStorage |

## Secrets

- `.env.local` and `desktop/.env` are gitignored. `.env.example` contains no values.
- Fake placeholder keys are detected (`src/lib/integrations.ts`), and the dependent features are shown as unavailable rather than pretending to work.
- `STRIPE_SECRET_KEY` must be a **test** key. Live keys (`sk_live_`) are refused for checkout.
- The seed script refuses non-local Supabase URLs unless `SEED_ALLOW_REMOTE=yes`, and reads passwords from `SEED_DEMO_PASSWORD`.

## Known limitations

1. **Rate limiting is per instance and in memory.** On serverless (Vercel) each instance has its own window. Before real production use, move it to Upstash Redis or Vercel KV, or rely on Supabase Auth limits and the Vercel firewall.
2. **No email delivery for invitations.** Links are shown once to the inviting staff member, who shares them out of band.
3. **Desktop sessions don't survive a restart.** The secure alternative, storing the refresh token in the OS keychain (`keyring` crate), is not implemented.
4. **DB tests run on PGlite, not Supabase.** The `auth` schema is a shim. Supabase-specific behaviour (Auth emails, PostgREST, GoTrue hooks) is untested until it runs against a real project.
5. **Desktop app not run manually.** The crate compiles and its unit tests pass in CI (`cargo fmt`, `clippy -D warnings`, `cargo test`). The packaged app hasn't been launched and smoke-tested on a desktop OS.

## Review checklist (performed 2026-12-18)

- [x] Every exported server action calls a `require*` guard, checked by a script over `src/server/*`.
- [x] Every `"use client"` file imports only `"use server"` action modules from `src/server`, never the admin or Stripe clients.
- [x] No secret prefixes (`sb_secret_`, `sk_test_`, `whsec_`) in `.next/static` or `desktop/dist`. The desktop bundle contains only guard string literals.
- [x] No `dangerouslySetInnerHTML`.
- [x] Mutation check: weakening one RLS policy made the security tests fail. The policy was restored.
- [x] Webhook signature verification tested with real `stripe` signing helpers (valid, tampered, wrong secret, stale timestamp).

## Reporting

This is a portfolio project with fictional data. Please report issues through the repository's issue tracker.

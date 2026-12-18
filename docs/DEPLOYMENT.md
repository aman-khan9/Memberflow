# Deployment

> **Status:** not deployed. Deployment needs the owner's Supabase project, Stripe **test** account and Vercel authorization, and none of these have been provided. No URL exists yet. The desktop placeholder (`https://memberflow.vercel.app` in earlier scaffolding) has been removed in favour of a bundled frontend, so nothing needs replacing after deployment.

## 1. Supabase

1. Create a project (the free tier is enough), then link and push migrations from your machine:
   ```bash
   npx supabase login
   npx supabase link --project-ref <ref>
   npx supabase db push          # applies supabase/migrations in order
   ```
   Run this only against the new, empty project. The migrations are not written to be applied over an unrelated existing schema.
2. **Auth → URL configuration:** set Site URL to the production URL. Add `https://<domain>/auth/callback` and `https://<domain>/auth/confirm` as redirect URLs.
3. **Auth → Email:** keep "Confirm email" enabled. For production volume, configure custom SMTP.
4. Copy the **publishable** key and the **secret** key from Project Settings → API Keys.
5. Optional demo data, from your machine only:
   ```bash
   SEED_DEMO_PASSWORD='<choose one>' SEED_ALLOW_REMOTE=yes npm run db:seed
   ```

## 2. Stripe (test mode only)

1. In the Stripe dashboard **test mode**, create a product and a recurring price for each plan you want to sell.
2. Configure the Customer Portal (Settings → Billing → Customer portal) so that customers can cancel and update payment methods.
3. Add a webhook endpoint `https://<domain>/api/stripe/webhook` with these events: `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_failed`. Copy its signing secret.
4. In MemberFlow, as an owner, open **Plans** and link each plan to its `price_…` ID. The server checks that the amount, currency and interval match.

For local testing, run `stripe listen --forward-to localhost:3000/api/stripe/webhook` and use the `whsec_…` it prints. Test card: `4242 4242 4242 4242`.

The app refuses `sk_live_` keys: billing shows as disabled.

## 3. Vercel

1. Import the repository. The framework preset is Next.js and no `vercel.json` is required.
2. Environment variables (Production and Preview):

| Name | Exposure | Value |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | public | `https://<ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | public | `sb_publishable_…` |
| `NEXT_PUBLIC_SITE_URL` | public | `https://<domain>` |
| `SUPABASE_SECRET_KEY` | **server only** | `sb_secret_…` |
| `STRIPE_SECRET_KEY` | **server only** | `sk_test_…` |
| `STRIPE_WEBHOOK_SECRET` | **server only** | `whsec_…` |

3. Deploy, then check that `GET /api/health` returns `{"ok":true,"stripeConfigured":true,"serverKeyConfigured":true}`.
4. Update the Supabase Auth URLs and the Stripe webhook endpoint to the final domain.

## 4. Desktop app

```bash
cp desktop/.env.example desktop/.env   # VITE_SUPABASE_URL + publishable key only
npm run tauri dev                      # requires Rust stable + platform WebView deps
npm run tauri build                    # produces installers in src-tauri/target/release/bundle
```

Code signing (Windows Authenticode, macOS notarization) is not configured.

## 5. CI

`.github/workflows/ci.yml` runs on pushes to `main` and on pull requests:

- **web:** lint, typecheck, Vitest (unit and PGlite DB tests), production build, desktop frontend build, Playwright.
- **desktop:** desktop frontend build, then `cargo fmt --check`, `cargo clippy -D warnings`, `cargo test` on Ubuntu.

CI uses placeholder public env values. No secrets are needed for CI.

## Pre-launch checklist

- [ ] Migrations applied to a fresh project. `npm run db:types` regenerated and diff reviewed
- [ ] DB security tests re-run against local Supabase (`supabase start`) in addition to PGlite
- [ ] Auth redirect URLs and email templates checked end-to-end
- [ ] Stripe test checkout → webhook → membership active verified. Cancel and payment-failure paths verified with test clocks
- [ ] Rate limiting moved to a shared store (see SECURITY.md)
- [ ] Desktop app compiled and smoke-tested on each target OS

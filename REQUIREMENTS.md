# MemberFlow — Implementation Requirements

## 1. Continue the existing repository

Act as a senior full-stack engineer. Continue the existing MemberFlow repository, not a new scaffold. Inspect the actual directory structure, package manifests, existing Supabase clients, src/proxy.ts, environment validation, Stripe client, Tauri configuration, tests and CI before making changes. Preserve working functionality and adapt paths to the existing structure. Use Next.js 16, React 19, strict TypeScript, Tailwind 4, shadcn/ui, Supabase PostgreSQL and Auth, Stripe, Tauri 2 and Rust. Verify APIs against official documentation. Do not downgrade dependencies without a documented reason.

The initial scaffold reportedly passes lint, type checking, nine unit tests, production build and two Playwright tests. Re-run these checks. No MemberFlow features have been implemented yet. Rust and Docker are reportedly unavailable locally; do not claim desktop or database integration tests passed until actually executed. Fake environment keys are not usable credentials.

## 2. Product scope and priorities

MemberFlow is a demonstration SaaS for small businesses, clubs and gyms to manage members, membership plans, subscriptions, payments and announcements. It includes an administrative web dashboard, a protected members-only portal and a lightweight native desktop companion. Use fictional data only. Prioritize a polished deployed Next.js/Supabase portal suitable for a portfolio and a 7–14 day delivery cycle. Do not imply that this is a real client project.

P0: database, authentication, tenant isolation, member management, protected portal, deployment.
P1: Stripe test-mode subscriptions, dashboard analytics, announcements and audit history.
P2: Tauri/Rust companion, CSV exports, optional enhancements.

## 3. Authentication and roles

Implement registration, email verification, login/logout, password reset, protected routes, invitations and secure session handling using the existing Supabase SSR clients. Google OAuth is optional. Use the existing proxy for session refresh and coarse routing; enforce authorization in server operations and RLS independently.

Organizations are tenants. A user can belong to multiple organizations and switch between them. Roles are organization-scoped:
- Owner: organization settings, billing configuration, administrator and member management.
- Administrator: member management, plans, announcements and operational reports; cannot promote themselves or manage owners or organization billing settings.
- Member: own profile, membership, subscription, invoices and published announcements only.

Create organizations and initial owner membership atomically through a carefully secured database function or trusted server operation. Invitations must expire, be single-use, match the authenticated email and never grant a role beyond the inviter's authority. Prevent removal of the last owner. Do not accept a client-supplied role as proof of authorization.

## 4. PostgreSQL data model

Create versioned Supabase SQL migrations, generated TypeScript database types and seed data. Use UUIDs, timestamptz, foreign keys, unique constraints, check constraints, indexes and updated_at handling. Store monetary amounts as integer minor units with currency codes. Suggested tables and minimum fields:

- profiles: id referencing auth.users, display_name, avatar_url, created_at, updated_at.
- organizations: id, name, slug, settings, created_at, updated_at.
- organization_members: organization_id, user_id, role, status, joined_at; unique organization/user pair.
- membership_plans: id, organization_id, name, description, amount_minor, currency, billing_interval (month/year), stripe_price_id, active, timestamps.
- memberships: id, organization_id, user_id, plan_id, status (pending/active/inactive/expired), start_at, end_at, timestamps. Enforce one current membership per organization/user; preserve historical rows if needed.
- subscriptions: id, organization_id, user_id, membership_id, stripe_customer_id, stripe_subscription_id (unique), stripe_price_id, status, current_period_start/end, cancel_at_period_end, timestamps.
- payments: id, organization_id, user_id, subscription_id, stripe_payment_intent_id where available, amount_minor, currency, status, paid_at, timestamps.
- invoices: id, organization_id, user_id, subscription_id, stripe_invoice_id (unique), amount_due_minor, amount_paid_minor, currency, status, hosted_invoice_url, timestamps.
- announcements: id, organization_id, title, body, published_at, author_id, timestamps.
- invitations: id, organization_id, email, role, token_hash, expires_at, accepted_at, invited_by.
- audit_logs: id, organization_id, actor_id, action, entity_type, entity_id, safe metadata, created_at.
- webhook_events: stripe_event_id (unique), event_type, processing_status, processed_at, error summary, created_at; trusted server access only.

Use composite foreign keys or equivalent database constraints to prevent cross-tenant references. Index tenant IDs, membership lookups, statuses and external identifiers. Document any schema changes and the reasons.

## 5. RLS and security

Enable RLS on every exposed table. Default deny. Use narrowly scoped helper functions for tenant membership and role checks; avoid recursive policies. If SECURITY DEFINER is necessary, set a safe search_path, qualify object names, restrict execution grants and validate auth.uid(). Members can read their own private records and published organization announcements. Administrators and owners can read tenant operational records only as required by their roles. Profile updates must not allow role or payment manipulation. Restrict sensitive column writes using grants, trusted RPCs or server-only operations. Billing status, Stripe IDs, invoices and webhook records must not be writable by ordinary clients. Audit logs are append-only for trusted operations. Never expose service-role keys in browser or desktop bundles. Validate all inputs with Zod. Verify tenant and role on every privileged endpoint, including exports. Add rate limiting to sensitive public endpoints where feasible and document limitations. Test anonymous, member, administrator, owner and cross-tenant access, including attempts to escalate privileges.

## 6. Web features

### Public pages
Build a responsive landing page, features, pricing, FAQ, sign-in and registration. Clearly label demo legal pages. Use a restrained, accessible design with consistent spacing, typography, responsive navigation, light/dark mode, keyboard accessibility and useful loading, empty and error states.

### Admin dashboard
Display total members, active/expired memberships, monthly recurring revenue, recent payments, membership growth, revenue trends, plan distribution and recent activity. Calculate metrics from authorized database records. Define MRR as active recurring subscription amounts normalized to a monthly interval, not total historical payments. Avoid combining currencies without conversion; use one currency for the demo. Label seeded historical records separately from Stripe test transactions. Add date filters where relevant.

### Member management
Implement invite, list, detail, edit permitted fields, assign plans, activate/deactivate eligible non-paid memberships, search, filter, sort, pagination and CSV export. Do not let manual membership changes override verified paid subscription status. Confirm destructive actions and audit significant changes. Escape spreadsheet formula prefixes in CSV exports.

### Member portal
Build protected pages for membership status, plan, profile, plan selection, subscription management, payment history, invoices and announcements. A member must never see another member's private data. Ensure the portal works independently as a small-business members-only demonstration.

### Organization settings and announcements
Implement organization switching, owner settings, permitted role management, announcement CRUD and publishing. Every visible control should work or be explicitly labeled unavailable. No fake success notifications.

## 7. Stripe billing rules

Use Stripe test mode and a single Stripe test merchant account. This is not a Stripe Connect or independent merchant payout system. Use monthly and annual recurring prices created in Stripe. Only trusted configuration may associate a plan with a Stripe price; verify currency, amount and interval. Create Checkout sessions on the server using authenticated tenant/member context and database-resolved prices. Never accept arbitrary price IDs, amounts or customer IDs from clients. Scope Stripe customers to organization/user pairs. Prevent accidental duplicate active subscriptions. Use Stripe Customer Portal for cancellation and payment method management. Allow cancellation at period end; retain access until the paid entitlement ends, according to verified Stripe state. Document treatment of trialing, past_due, unpaid, incomplete and canceled statuses. Do not grant paid access solely from a success redirect.

Implement a webhook route with raw body signature verification. Handle checkout.session.completed, customer.subscription.created/updated/deleted, invoice.paid and invoice.payment_failed. Resolve ownership from trusted server-created metadata and existing mappings; reject mismatches. Synchronize subscriptions, memberships, payments and invoices using verified Stripe state. Account for duplicate and out-of-order events; use transactional event processing or an equivalent retry-safe mechanism. A failed event must remain retryable and must not be marked processed before changes commit. Do not log secrets or sensitive payment details. Add tests for invalid signatures, duplicates, failure retries, out-of-order updates and unauthorized checkout requests.

## 8. Desktop application (Tauri 2 + Rust)

Build a lightweight React/TypeScript desktop companion with authenticated dashboard, member directory, membership information, recent activity, preferences and CSV export. Reuse shared types and validation where practical. Inspect the existing desktop shell. Prefer a bundled local frontend for native commands; do not grant broad native capabilities to a remotely hosted website. If retaining a hosted webview, keep it isolated from privileged native APIs and document the security boundary. Never enable unrestricted filesystem or shell access.

Implement meaningful Rust commands for CSV serialization, user-selected native file saving, local non-sensitive preferences and native notifications. Validate command inputs, handle errors and restrict permissions to necessary capabilities. Use authenticated Supabase requests with RLS or protected backend APIs. Never embed server credentials. Do not store tokens in plaintext preferences; use an appropriate secure session strategy or require sign-in again. Add Rust tests for serialization, invalid input and preferences. Replace the placeholder hosted URL only after the actual deployment URL is known. If Rust is unavailable, implement and document the code but explicitly mark compilation and runtime verification pending; do not claim CI passed without evidence.

## 9. Testing and quality gates

Use Vitest, Playwright and Rust tests. Add database integration tests (local Supabase or an explicitly authorized disposable test project) for tenant isolation, roles, invitations, cross-tenant foreign keys and privileged field updates. Add tests for login, protected routes, member CRUD, validation, announcements, dashboard calculations, Stripe webhook behavior and desktop commands. Keep unit tests independent of live secrets. Test realistic failure and empty states. Run lint, TypeScript checks, unit tests, production build and Playwright after each relevant phase. Run cargo fmt --check, clippy and cargo test when Rust is available. Record actual commands and outcomes; distinguish passing, failing and blocked tests.

## 10. Deployment and environment

Prepare Vercel deployment for the existing Next.js app. Provide .env.example with public Supabase URL/publishable key, server-only Supabase secret/service-role key if required, Stripe secret key, webhook signing secret, and canonical app URL. Adapt names to the existing env module. Never commit .env.local or secrets. Validate configuration at appropriate runtime boundaries; fake keys must not be treated as working integrations.

Document Supabase project creation, migrations, seed loading, Auth redirect URLs, demo account setup, Stripe test products/prices, Stripe CLI webhook forwarding, Vercel environment variables and production webhook configuration. Document Tauri prerequisites and Windows build steps (Rust toolchain, platform dependencies and WebView2 as applicable). Preserve and extend GitHub Actions for web checks and native builds. Do not create paid resources, use live payments, push commits or deploy externally without authorization. Do not run destructive migrations against an unknown database. Ask for credentials through local environment setup, never require secrets pasted into chat.

## 11. Demo data and documentation

Provide a fictional organization with owner/admin/member demo accounts, plans, announcements and historical records. Create Auth users through a documented supported seed/setup mechanism, not insecure hardcoded production credentials. Use only fictional personal information. If public demo access is enabled, use an isolated demo tenant with restricted privileges and a safe reset strategy; never expose real customer data.

Maintain README.md with overview, screenshots (actual screenshots only), setup, architecture, schema, environment configuration, test commands, deployment, demo access and known limitations. Add docs/ARCHITECTURE.md, DATABASE.md, SECURITY.md, API.md, DEPLOYMENT.md and PROJECT_CASE_STUDY.md. Include architecture and ER diagrams, business rules, trade-offs, actual test results and scope cuts. Do not invent clients, performance metrics, users, testimonials or deployment links.

## 12. Execution plan and acceptance criteria

Update TASKS.md with completed scaffold work and remaining tasks. Implement incrementally:
- Phase 2A: schema, RLS, auth, invitations and tenant switching.
- Phase 2B: member management, plans, protected portal and public pages.
- Phase 3: Stripe test billing and webhook synchronization.
- Phase 4: analytics, announcements, audit logs and responsive polish.
- Phase 5: Tauri/Rust desktop companion.
- Phase 6: security review, tests, documentation and deployment preparation.

After each phase, run available checks, fix regressions, update TASKS.md and report actual blockers. Continue implementing independent work when Docker, Rust or credentials are missing. Do not stop at a plan. If an external dependency prevents verification, clearly mark that feature unverified and provide the exact steps needed to unblock it. Prioritize a working deployed members-only web portal over optional desktop features. The final deliverable should include the working web app, migrations, tenant security, test-mode billing, desktop source, tests, documentation and a real deployment URL once authorized and deployed.

Begin now by inspecting the repository and implementing Phase 2A. Do not recreate the scaffold.

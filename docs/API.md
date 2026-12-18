# API

MemberFlow has no public REST API. Its surfaces are listed below.

## HTTP routes

| Route | Method | Auth | Behaviour |
| --- | --- | --- | --- |
| `/api/health` | GET | public | `{ ok, stripeConfigured, serverKeyConfigured }`, booleans only, with no versions or keys |
| `/api/members/export` | GET | staff of the current org | CSV (UTF-8 BOM, CRLF, formula-escaped): name, email, role, member status, plan, membership status, joined. Private notes are never included. 401 when signed out, 403 for members, 413 above 10,000 members (never a partial file) |
| `/api/stripe/webhook` | POST | Stripe signature | Raw-body `constructEvent`. 503 if Stripe isn't configured, 400 if the signature is bad, 200 for processed/duplicate/ignored/rejected, 409 while another worker holds the event, 500 on transient failure (Stripe retries) |
| `/auth/callback` | GET | — | PKCE `code` exchange, then a safe redirect to `next` |
| `/auth/confirm` | GET | — | `token_hash` + `type` OTP verification (signup, recovery, email change), then a safe redirect |

**Stripe events handled:** `checkout.session.completed`, `customer.subscription.created|updated|deleted`, `invoice.paid`, `invoice.payment_failed`. Other events are recorded as ignored. The webhook always re-fetches the subscription or invoice from Stripe before applying it.

## Server Actions (`src/server/*`, `src/app/(auth)/actions.ts`)

Every action validates its input with Zod, authorizes the caller, and returns `ActionResult<T> = { ok: true, data?, message? } | { ok: false, error, fieldErrors? }`.

| Module | Action | Who |
| --- | --- | --- |
| auth | `signIn`, `signUp`, `requestPasswordReset`, `updatePassword`, `signOut` | public / signed in (rate-limited) |
| org | `createOrganization` | signed in (max 5 owned) |
| | `switchOrganization` | member of the target org |
| | `acceptInvitation` | signed in, verified email matching the invite |
| | `updateOrganizationSettings` | owner |
| members | `inviteMember` → one-time link | owner (any role), admin (members only) |
| | `revokeInvitation`, `setMemberStatus`, `removeMember`, `updateMemberNotes`, `assignMembership`, `setMembershipStatus` | staff (DB re-checks the target's role) |
| | `changeMemberRole` | owner |
| plans | `savePlan`, `setPlanActive` | staff |
| | `linkStripePrice`, `unlinkStripePrice` | owner, with the price verified in Stripe (test mode, recurring, same amount, currency and interval) |
| billing | `startCheckout(planId)` | member of the org. The price comes from the DB, duplicate subscriptions are blocked (DB and Stripe), and customer creation is idempotent |
| | `openCustomerPortal` | user with a billing customer in this org |
| announcements | `saveAnnouncement`, `setAnnouncementPublished`, `deleteAnnouncement` | staff |
| profile | `updateProfile` | signed in (own profile) |

## Postgres RPCs

Callable by `authenticated` (each re-checks the caller's role internally):

```
create_organization(p_name, p_slug) → uuid
create_invitation(p_org, p_email, p_role, p_token_hash, p_ttl_hours) → uuid
revoke_invitation(p_invitation)
accept_invitation(p_token_hash) → uuid (organization)
change_member_role(p_org, p_user, p_role)
set_member_status(p_org, p_user, p_status)
remove_member(p_org, p_user)
update_member_notes(p_org, p_user, p_notes)
assign_membership(p_org, p_user, p_plan, p_end_at) → uuid
set_membership_status(p_membership, p_status)
```

Callable by `service_role` only:

```
claim_webhook_event(p_event_id, p_type) → 'process' | 'duplicate' | 'in_progress'
fail_webhook_event(p_event_id, p_error)
ignore_webhook_event(p_event_id, p_reason)
apply_stripe_sync(p_event_id, p_payload) → text
reset_demo_organization(p_org)
```

## Desktop commands (Tauri `invoke`)

| Command | Args | Returns | Notes |
| --- | --- | --- | --- |
| `export_members_csv` | `rows: MemberRow[]` (≤10,000, validated), `suggestedName` (safe basename) | saved path or `null` if cancelled | Native save dialog. Rust writes only the chosen file |
| `get_preferences` | — | `Preferences` | Defaults if the file is missing or invalid |
| `set_preferences` | `prefs` (theme, pageSize 10–100, notifications, lastOrganizationId UUID) | `Preferences` | Unknown fields are rejected. Atomic write to the app config dir |
| `notify` | `title` (1–80), `body` (≤300) | `bool` (false if disabled by the user) | Native notification |

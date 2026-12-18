# Database

Postgres via Supabase. Migrations live in `supabase/migrations/` and apply in filename order:

| Migration | Contents |
| --- | --- |
| `…0100_core_schema.sql` | Enums, tables, constraints, indexes, `updated_at` triggers, profile sync from `auth.users`, append-only audit trigger |
| `…0200_security.sql` | `member_notes`, `private` role helpers, grants (revoke-all, then selective), RLS policies, linked-plan guard, `member_directory` view |
| `…0300_rpc.sql` | Tenant RPCs (organizations, invitations, roles, members, memberships) and audit triggers |
| `…0400_stripe_sync.sql` | Webhook event claim/fail/ignore and the atomic `apply_stripe_sync` |
| `…0500_demo_reset.sql` | Service-role-only purge of an `is_demo` tenant |

## Entities

```
auth.users ─1:1─ profiles
organizations ─┬─< organization_members >── profiles
               ├─< membership_plans
               ├─< memberships ───────── plan (same org)
               ├─< billing_customers (org,user) → Stripe customer
               ├─< subscriptions ─────── membership, plan (same org)
               ├─< invoices ─< payments
               ├─< announcements
               ├─< invitations (token_hash only)
               ├─< member_notes (staff only)
               └─< audit_logs (append-only)
webhook_events (global, service role only)
```

**Tenant integrity.** Child tables reference `(organization_id, X)` composite keys, so a row can never point at a plan, membership or subscription from another tenant, even if an RLS bug let someone attempt it. `membership_plans` references `organizations (id, currency)`, which pins plan currency to the organization's currency.

## Roles and access

| Data | Owner | Admin | Member | Anonymous |
| --- | --- | --- | --- | --- |
| Organization settings | read/write | read/write | read | — |
| Member list, notes, audit log | read | read | own row only | — |
| Invite | any role | members only | — | — |
| Change roles / remove admins | ✓ (last-owner guarded) | — | — | — |
| Plans | read/write; Stripe price link | read/write | read active | — |
| Announcements | read/write | read/write | read published | — |
| Own membership, subscription, invoices, payments | ✓ | ✓ | own only | — |
| Subscriptions/invoices/payments writes | webhook (service role) only | | | |

Role checks use `private.has_org_role(org, roles[])`, a `SECURITY DEFINER` function with an empty `search_path`, inside policies and RPCs. Clients have no execute right on anything in `private` except these read-only helpers.

## Business rules enforced in SQL

- **Organizations:** a user can own at most 5 (`create_organization`). The creator becomes the owner. Slugs are unique and pattern-checked.
- **Invitations:**
  - Admins can invite only `member`. The TTL is 1–336 hours.
  - A new invite revokes the previous open invite for the same email.
  - Acceptance requires a verified email that matches the invite, single use (`FOR UPDATE`), and an unexpired invite. It also re-checks that the inviter still has authority.
  - Removed members are re-activated. Suspended members cannot use an invite to unsuspend themselves.
- **Owners:** an organization always keeps at least one active owner. Owner rows are locked during role and status changes.
- **Memberships:**
  - At most one `pending`/`active` membership per member per organization (partial unique index).
  - Manual changes are refused while a paid Stripe subscription governs the membership.
  - Removing a member with a paid subscription is refused.
- **Plans:** once linked to a Stripe price, amount, currency and interval cannot change until the plan is unlinked (`guard_linked_plan`). Clients cannot write `stripe_price_id`; only the owner-verified server path can.
- **Audit:** organization, plan and announcement changes and all RPC actions write `audit_logs` rows. Updates and deletes are rejected by trigger (except the demo purge, below).

## Stripe synchronisation

`apply_stripe_sync(event_id, payload)` runs as the service role in one transaction:

1. The event must have been claimed (`claim_webhook_event` returns `process`, `duplicate` or `in_progress`; a lock older than 2 minutes is taken over).
2. It validates ownership. The organization member must exist, the Stripe customer must map to that (org, user), the plan must belong to the org with a matching currency and linked price, and an existing subscription must not change owner. Any violation raises `MF001`, and the event is recorded as rejected.
3. Snapshots older than the stored `stripe_synced_at` are ignored, which handles out-of-order delivery.
4. It upserts the subscription. A new paid subscription supersedes the member's current manual membership, and the linked `stripe` membership is created or updated through `private.membership_status_for`.
5. It upserts the invoice and payment. Paid states never regress to unpaid.
6. It writes the audit entry and marks the event `processed` in the same transaction. A failure rolls everything back, and the route marks the event `failed` for Stripe to retry.

**Entitlement mapping:**

| Subscription | Membership |
| --- | --- |
| active, trialing | active |
| past_due | active (grace) |
| incomplete | pending |
| canceled, unpaid, incomplete_expired, paused | expired / inactive |

## Demo tenant

`scripts/seed-demo.ts` creates **Northside Climbing Collective**, a fictional organization flagged `is_demo`. Its Auth users are created through the Auth Admin API, and its billing rows use `source = 'seed'` with fake Stripe-style IDs. The dashboard labels seeded revenue separately. `reset_demo_organization(org)` (service role only) refuses non-demo tenants. It records the purge in `private.demo_purges`, which no client role can access, so the append-only and audit triggers allow the cascade.

## Types

`src/lib/supabase/database.types.ts` is hand-maintained in `supabase gen types` format. Once Docker is available, run `npm run db:start && npm run db:types` and review the diff.

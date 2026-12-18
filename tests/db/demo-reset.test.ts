// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createTestDb, rejects } from "./harness";

describe("reset_demo_organization", () => {
  it("purges only demo tenants, and only via the service role", async () => {
    const db = await createTestDb();
    const owner = await db.createUser("owner@demo.test");
    const org = (await db.user(owner, "select public.create_organization('Demo', 'demo-org') as id"))[0]!.id as string;
    const real = (await db.user(owner, "select public.create_organization('Real', 'real-org') as id"))[0]!.id as string;

    expect(await rejects(db.user(owner, "select public.reset_demo_organization($1)", [org]))).toMatch(/permission denied/);
    expect(await rejects(db.service("select public.reset_demo_organization($1)", [real]))).toMatch(/only demo organizations/);
    // Clients can neither touch the purge registry nor delete audit rows.
    expect(await rejects(db.user(owner, "insert into private.demo_purges values ($1)", [org]))).toMatch(/permission denied/);
    expect(await rejects(db.service("insert into private.demo_purges values ($1)", [org]))).toMatch(/permission denied/);
    expect(await rejects(db.user(owner, "delete from public.audit_logs where organization_id = $1", [org]))).toMatch(/permission denied/);

    await db.admin("update public.organizations set is_demo = true where id = $1", [org]);
    // Full graph like the seed script creates: plans (one Stripe-linked), membership, seeded billing, announcements.
    const member = await db.createUser("member@demo.test");
    await db.admin("insert into public.organization_members (organization_id, user_id, role) values ($1, $2, 'member')", [org, member]);
    const plan = (await db.admin("insert into public.membership_plans (organization_id, name, amount_minor, currency, billing_interval, stripe_price_id) values ($1, 'Monthly', 4900, 'usd', 'month', 'price_demo1') returning id", [org]))[0]!.id;
    const ms = (await db.admin("insert into public.memberships (organization_id, user_id, plan_id, status, source, start_at) values ($1, $2, $3, 'active', 'seed', now()) returning id", [org, member, plan]))[0]!.id;
    const sub = (await db.admin("insert into public.subscriptions (organization_id, user_id, membership_id, plan_id, source, stripe_customer_id, stripe_subscription_id, stripe_price_id, status, unit_amount_minor, currency, billing_interval) values ($1, $2, $3, $4, 'seed', 'cus_seed1', 'sub_seed1', 'price_demo1', 'active', 4900, 'usd', 'month') returning id", [org, member, ms, plan]))[0]!.id;
    const inv = (await db.admin("insert into public.invoices (organization_id, user_id, subscription_id, source, stripe_invoice_id, amount_due_minor, amount_paid_minor, currency, status) values ($1, $2, $3, 'seed', 'in_seed1', 4900, 4900, 'usd', 'paid') returning id", [org, member, sub]))[0]!.id;
    await db.admin("insert into public.payments (organization_id, user_id, subscription_id, invoice_id, source, amount_minor, currency, status, paid_at) values ($1, $2, $3, $4, 'seed', 4900, 'usd', 'succeeded', now())", [org, member, sub, inv]);
    await db.admin("insert into public.announcements (organization_id, author_id, title, body, published_at) values ($1, $2, 'Hello demo', 'Body', now())", [org, owner]);
    await db.service("select public.reset_demo_organization($1)", [org]);
    expect(await db.admin("select id from public.organizations where id = $1", [org])).toEqual([]);
    expect(await db.admin("select id from public.audit_logs where organization_id = $1", [org])).toEqual([]);
    expect(await db.admin("select id from public.audit_logs where organization_id = $1", [real])).not.toEqual([]);
    expect(await db.admin("select * from private.demo_purges")).toEqual([]);
    for (const t of ["membership_plans", "memberships", "subscriptions", "invoices", "payments", "announcements", "organization_members"]) {
      expect(await db.admin(`select 1 from public.${t} where organization_id = $1`, [org])).toEqual([]);
    }
    // The purge record is cleared: audit logs stay append-only afterwards.
    expect(await rejects(db.service("delete from public.audit_logs where organization_id = $1", [real]))).toMatch(/append-only/);
  });
});

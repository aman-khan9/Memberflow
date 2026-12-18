// @vitest-environment node
import { beforeAll, describe, expect, it } from "vitest";
import { createTestDb, newInviteToken, rejects, type Db } from "./harness";

let db: Db;
let org: string;
let owner: string;
let member: string;
let otherOrg: string;
let plan: string;
let evt = 0;
const nextEvent = () => `evt_test${++evt}`;

function subscriptionPayload(over: Record<string, unknown> = {}, fetchedAt = Date.now()) {
  return {
    fetched_at: fetchedAt,
    subscription: {
      id: "sub_abc",
      organization_id: org,
      user_id: member,
      plan_id: plan,
      customer_id: "cus_member1",
      status: "active",
      price_id: "price_monthly1",
      unit_amount: 4900,
      currency: "usd",
      interval: "month",
      quantity: 1,
      current_period_start: 1_760_000_000,
      current_period_end: 1_762_600_000,
      cancel_at_period_end: false,
      canceled_at: null,
      start_date: 1_760_000_000,
      ended_at: null,
      ...over,
    },
  };
}

async function process(payload: unknown, eventId = nextEvent()) {
  const claim = await db.serviceValue("select public.claim_webhook_event($1, 'customer.subscription.updated')",
    [eventId],
  );
  expect(claim).toBe("process");
  const result = await db.serviceValue("select public.apply_stripe_sync($1, $2)", [
    eventId,
    payload,
  ]);
  return { eventId, result };
}

beforeAll(async () => {
  db = await createTestDb();
  owner = await db.createUser("owner@club.test");
  member = await db.createUser("member@club.test");
  const other = await db.createUser("other@else.test");
  [{ create_organization: org }] = (await db.user(owner, "select public.create_organization('Club', 'club')")) as [{ create_organization: string }];
  [{ create_organization: otherOrg }] = (await db.user(other, "select public.create_organization('Else', 'else')")) as [
    { create_organization: string },
  ];
  const { token, hash } = newInviteToken();
  await db.user(owner, "select public.create_invitation($1, 'member@club.test', 'member', $2)", [org, hash]);
  await db.user(member, "select public.accept_invitation($1)", [token]);
  [{ id: plan }] = (await db.user(
    owner,
    `insert into public.membership_plans (organization_id, name, amount_minor, currency, billing_interval)
     values ($1, 'Monthly', 4900, 'usd', 'month') returning id`,
    [org],
  )) as [{ id: string }];
  await db.service("update public.membership_plans set stripe_price_id = 'price_monthly1' where id = $1", [plan]);
  // Manual membership that the paid subscription should supersede.
  await db.user(owner, "select public.assign_membership($1, $2, $3)", [org, member, plan]);
  await db.service("insert into public.billing_customers (organization_id, user_id, stripe_customer_id) values ($1, $2, 'cus_member1')", [
    org,
    member,
  ]);
});

describe("webhook event functions", () => {
  it("are not callable by clients", async () => {
    expect(await rejects(db.user(member, "select public.claim_webhook_event('evt_x1', 'x')"))).toMatch(/permission denied/);
    expect(await rejects(db.user(owner, "select public.apply_stripe_sync('evt_x1', '{}'::jsonb)"))).toMatch(/permission denied/);
    expect(await rejects(db.anon("select public.claim_webhook_event('evt_x1', 'x')"))).toMatch(/permission denied/);
  });

  it("refuse to apply an unclaimed event", async () => {
    expect(await rejects(db.service("select public.apply_stripe_sync('evt_unclaimed', $1)", [subscriptionPayload()]))).toMatch(/not claimed/);
  });
});

describe("apply_stripe_sync", () => {
  it("creates the subscription and an active paid membership, superseding the manual one", async () => {
    const { eventId, result } = await process(subscriptionPayload());
    expect(result).toBe("applied");
    const memberships = await db.admin<{ status: string; source: string }>(
      "select status, source from public.memberships where organization_id = $1 and user_id = $2 order by created_at",
      [org, member],
    );
    expect(memberships).toEqual([
      { status: "inactive", source: "manual" },
      { status: "active", source: "stripe" },
    ]);
    const [ev] = await db.admin<{ processing_status: string }>("select processing_status from public.webhook_events where stripe_event_id = $1", [
      eventId,
    ]);
    expect(ev!.processing_status).toBe("processed");
  });

  it("treats a redelivered event as a duplicate", async () => {
    const { eventId } = await process(subscriptionPayload());
    const again = await db.serviceValue("select public.claim_webhook_event($1, 'x')",
      [eventId],
    );
    expect(again).toBe("duplicate");
  });

  it("reports an event currently being processed as in progress, and takes over stale locks", async () => {
    const id = nextEvent();
    await db.service("select public.claim_webhook_event($1, 'x')", [id]);
    const second = await db.serviceValue("select public.claim_webhook_event($1, 'x')", [id]);
    expect(second).toBe("in_progress");
    await db.admin("update public.webhook_events set locked_at = now() - interval '10 minutes' where stripe_event_id = $1", [id]);
    const third = await db.serviceValue("select public.claim_webhook_event($1, 'x')", [id]);
    expect(third).toBe("process");
  });

  it("keeps a failed event retryable and commits nothing from the failed attempt", async () => {
    const id = nextEvent();
    await db.service("select public.claim_webhook_event($1, 'x')", [id]);
    // Invalid status forces an error mid-transaction.
    await rejects(db.service("select public.apply_stripe_sync($1, $2)", [id, subscriptionPayload({ status: "bogus" })]));
    await db.service("select public.fail_webhook_event($1, 'boom')", [id]);
    const [ev] = await db.admin<{ processing_status: string; error_summary: string }>(
      "select processing_status, error_summary from public.webhook_events where stripe_event_id = $1",
      [id],
    );
    expect(ev).toEqual({ processing_status: "failed", error_summary: "boom" });
    const retry = await db.serviceValue("select public.claim_webhook_event($1, 'x')", [id]);
    expect(retry).toBe("process");
    const ok = await db.serviceValue("select public.apply_stripe_sync($1, $2)", [
      id,
      subscriptionPayload(),
    ]);
    expect(ok).toBe("applied");
  });

  it("ignores an older snapshot delivered after a newer one (out-of-order)", async () => {
    const t = Date.now() + 60_000;
    await process(subscriptionPayload({ status: "past_due" }, t));
    const { result } = await process(subscriptionPayload({ status: "active" }, t - 30_000));
    expect(result).toBe("stale");
    const [sub] = await db.admin<{ status: string }>("select status from public.subscriptions where stripe_subscription_id = 'sub_abc'");
    expect(sub!.status).toBe("past_due");
  });

  it("retains access when cancelled at period end, and expires on deletion", async () => {
    const t = Date.now() + 120_000;
    await process(subscriptionPayload({ status: "active", cancel_at_period_end: true }, t));
    let [m] = await db.admin<{ status: string }>(
      "select status from public.memberships where organization_id = $1 and user_id = $2 and source = 'stripe'",
      [org, member],
    );
    expect(m!.status).toBe("active");
    await process(subscriptionPayload({ status: "canceled", ended_at: 1_762_600_000 }, t + 1000));
    [m] = await db.admin<{ status: string }>(
      "select status from public.memberships where organization_id = $1 and user_id = $2 and source = 'stripe'",
      [org, member],
    );
    expect(m!.status).toBe("expired");
  });

  it("records invoices and payments idempotently; a paid invoice never regresses", async () => {
    const t = Date.now() + 180_000;
    const invoice = {
      id: "in_001",
      customer_id: "cus_member1",
      number: "MF-0001",
      amount_due: 4900,
      amount_paid: 4900,
      currency: "usd",
      status: "paid",
      hosted_invoice_url: "https://invoice.stripe.test/i/1",
      period_start: 1_760_000_000,
      period_end: 1_762_600_000,
      payment_status: "succeeded",
      payment_intent_id: "pi_001",
      paid_at: 1_760_000_100,
    };
    await process({ ...subscriptionPayload({ status: "active" }, t), invoice });
    await process({ ...subscriptionPayload({ status: "active" }, t + 1), invoice });
    await process({ ...subscriptionPayload({ status: "active" }, t + 2), invoice: { ...invoice, status: "open", payment_status: "failed" } });
    const invoices = await db.admin<{ status: string }>("select status from public.invoices where stripe_invoice_id = 'in_001'");
    const payments = await db.admin<{ status: string; amount_minor: number }>(
      "select status, amount_minor from public.payments where stripe_payment_intent_id = 'pi_001'",
    );
    expect(invoices).toEqual([{ status: "paid" }]);
    expect(payments).toEqual([{ status: "succeeded", amount_minor: 4900 }]);
  });
});

describe("ownership validation (rejections)", () => {
  async function expectRejected(payload: unknown, pattern: RegExp) {
    const id = nextEvent();
    await db.service("select public.claim_webhook_event($1, 'x')", [id]);
    expect(await rejects(db.service("select public.apply_stripe_sync($1, $2)", [id, payload]))).toMatch(pattern);
  }

  it("rejects a customer that does not match the org/user mapping", async () => {
    await expectRejected(subscriptionPayload({ id: "sub_evil", customer_id: "cus_attacker" }), /customer does not match/);
  });

  it("rejects metadata pointing at another tenant", async () => {
    await expectRejected(subscriptionPayload({ id: "sub_evil2", organization_id: otherOrg }), /not a member/);
  });

  it("rejects a price that is not linked to the plan", async () => {
    await expectRejected(subscriptionPayload({ id: "sub_cheap", price_id: "price_cheap1" }), /price is not linked/);
  });

  it("rejects a plan from another organization", async () => {
    await expectRejected(subscriptionPayload({ id: "sub_evil3", plan_id: "00000000-0000-0000-0000-000000000000" }), /plan does not belong/);
  });

  it("rejects an invoice for a different customer", async () => {
    await expectRejected(
      {
        ...subscriptionPayload({}, Date.now() + 300_000),
        invoice: {
          id: "in_evil",
          customer_id: "cus_other",
          number: null,
          amount_due: 1,
          amount_paid: 1,
          currency: "usd",
          status: "paid",
          hosted_invoice_url: null,
          period_start: null,
          period_end: null,
          payment_status: "succeeded",
          payment_intent_id: null,
          paid_at: null,
        },
      },
      /invoice customer/,
    );
  });
});

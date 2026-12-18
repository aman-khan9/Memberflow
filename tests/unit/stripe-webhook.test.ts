import Stripe from "stripe";
import { describe, expect, it, vi } from "vitest";
import { membershipStatusFor } from "@/lib/stripe/entitlements";
import { priceMismatches } from "@/lib/stripe/price-check";
import { handleStripeEvent, type WebhookDeps } from "@/lib/stripe/webhook";

const stripe = new Stripe("sk_test_unit", { typescript: true });
const SECRET = "whsec_unit_test_secret";

function subscription(over: Partial<Stripe.Subscription> = {}): Stripe.Subscription {
  return {
    id: "sub_1",
    object: "subscription",
    status: "active",
    customer: "cus_1",
    cancel_at_period_end: false,
    canceled_at: null,
    start_date: 1_700_000_000,
    ended_at: null,
    metadata: { organization_id: "org-1", user_id: "user-1", plan_id: "plan-1" },
    items: {
      object: "list",
      data: [
        {
          id: "si_1",
          quantity: 1,
          current_period_start: 1_700_000_000,
          current_period_end: 1_702_600_000,
          price: { id: "price_1", unit_amount: 4900, currency: "usd", recurring: { interval: "month" } },
        },
      ],
    },
    ...over,
  } as unknown as Stripe.Subscription;
}

function event(type: string, object: unknown, id = "evt_1"): Stripe.Event {
  return { id, type, created: 1_700_000_000, data: { object } } as unknown as Stripe.Event;
}

function deps(over: Partial<WebhookDeps> = {}): WebhookDeps & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    retrieveSubscription: vi.fn(async () => subscription()),
    retrieveInvoice: vi.fn(async () => {
      throw new Error("not expected");
    }),
    claim: vi.fn(async () => "process" as const),
    apply: vi.fn(async () => {
      calls.push("apply");
      return "applied";
    }),
    fail: vi.fn(async () => {
      calls.push("fail");
    }),
    ignore: vi.fn(async (_id: string, reason: string) => {
      calls.push(`ignore:${reason}`);
    }),
    now: () => 1_700_000_500_000,
    ...over,
  };
}

describe("webhook signature verification", () => {
  const payload = JSON.stringify({ id: "evt_sig", object: "event", type: "invoice.paid", data: { object: {} } });

  it("accepts a correctly signed raw body", () => {
    const header = stripe.webhooks.generateTestHeaderString({ payload, secret: SECRET });
    expect(stripe.webhooks.constructEvent(payload, header, SECRET).id).toBe("evt_sig");
  });

  it("rejects a tampered body, wrong secret or stale timestamp", () => {
    const header = stripe.webhooks.generateTestHeaderString({ payload, secret: SECRET });
    expect(() => stripe.webhooks.constructEvent(payload.replace("evt_sig", "evt_bad"), header, SECRET)).toThrow();
    expect(() => stripe.webhooks.constructEvent(payload, header, "whsec_other")).toThrow();
    const old = stripe.webhooks.generateTestHeaderString({ payload, secret: SECRET, timestamp: Math.floor(Date.now() / 1000) - 3600 });
    expect(() => stripe.webhooks.constructEvent(payload, old, SECRET)).toThrow();
  });
});

describe("handleStripeEvent", () => {
  it("re-fetches the subscription and applies verified state", async () => {
    const d = deps();
    const out = await handleStripeEvent(event("customer.subscription.updated", { id: "sub_1", status: "canceled" }), d);
    expect(out.status).toBe(200);
    expect(d.retrieveSubscription).toHaveBeenCalledWith("sub_1");
    const [, payload] = (d.apply as ReturnType<typeof vi.fn>).mock.calls[0]!;
    expect(payload.fetched_at).toBe(1_700_000_500_000);
    // Uses the freshly retrieved status, not the (possibly stale) event payload.
    expect(payload.subscription).toMatchObject({ status: "active", price_id: "price_1", unit_amount: 4900, interval: "month" });
  });

  it("acknowledges duplicates without reprocessing", async () => {
    const d = deps({ claim: vi.fn(async () => "duplicate" as const) });
    const out = await handleStripeEvent(event("customer.subscription.updated", { id: "sub_1" }), d);
    expect(out).toEqual({ status: 200, body: { received: true, result: "duplicate" } });
    expect(d.apply).not.toHaveBeenCalled();
  });

  it("asks Stripe to retry when another worker holds the event", async () => {
    const d = deps({ claim: vi.fn(async () => "in_progress" as const) });
    expect((await handleStripeEvent(event("invoice.paid", { id: "in_1" }), d)).status).toBe(409);
  });

  it("marks transient failures as failed and returns 500 so Stripe retries", async () => {
    const d = deps({
      retrieveSubscription: vi.fn(async () => {
        throw new Error("Stripe API timeout");
      }),
    });
    const out = await handleStripeEvent(event("customer.subscription.created", { id: "sub_1" }), d);
    expect(out.status).toBe(500);
    expect(d.calls).toEqual(["fail"]);
  });

  it("rejects subscriptions not created by MemberFlow checkout (no metadata) without retry", async () => {
    const d = deps({ retrieveSubscription: vi.fn(async () => subscription({ metadata: {} })) });
    const out = await handleStripeEvent(event("customer.subscription.created", { id: "sub_1" }), d);
    expect(out.body).toEqual({ received: true, result: "rejected" });
    expect(d.apply).not.toHaveBeenCalled();
    expect(d.calls[0]).toMatch(/^ignore:rejected: subscription was not created/);
  });

  it("rejects ownership mismatches raised by the database (MF001) without retry", async () => {
    const d = deps({
      apply: vi.fn(async () => {
        throw Object.assign(new Error("rejected: customer does not match"), { code: "MF001" });
      }),
    });
    const out = await handleStripeEvent(event("customer.subscription.updated", { id: "sub_1" }), d);
    expect(out.status).toBe(200);
    expect(out.body).toEqual({ received: true, result: "rejected" });
  });

  it("ignores unhandled types and non-subscription checkouts", async () => {
    const d = deps();
    expect((await handleStripeEvent(event("charge.refunded", {}), d)).body).toEqual({ received: true, result: "ignored" });
    expect((await handleStripeEvent(event("checkout.session.completed", { mode: "payment" }, "evt_2"), d)).body).toEqual({
      received: true,
      result: "ignored",
    });
    expect(d.apply).not.toHaveBeenCalled();
  });

  it("resolves the subscription for invoice events from the re-fetched invoice", async () => {
    const invoice = {
      id: "in_1",
      customer: "cus_1",
      number: "0001",
      amount_due: 4900,
      amount_paid: 4900,
      currency: "usd",
      status: "paid",
      hosted_invoice_url: "https://invoice.stripe.test/x",
      period_start: 1,
      period_end: 2,
      parent: { type: "subscription_details", subscription_details: { subscription: "sub_1" } },
      payments: { data: [{ payment: { type: "payment_intent", payment_intent: "pi_1" } }] },
      status_transitions: { paid_at: 3 },
    };
    const d = deps({ retrieveInvoice: vi.fn(async () => invoice as unknown as Stripe.Invoice) });
    await handleStripeEvent(event("invoice.paid", { id: "in_1" }), d);
    const [, payload] = (d.apply as ReturnType<typeof vi.fn>).mock.calls[0]!;
    expect(payload.invoice).toMatchObject({ id: "in_1", payment_status: "succeeded", payment_intent_id: "pi_1", customer_id: "cus_1" });
  });

  it("records failed payments for invoice.payment_failed", async () => {
    const invoice = {
      id: "in_2",
      customer: "cus_1",
      number: null,
      amount_due: 4900,
      amount_paid: 0,
      currency: "usd",
      status: "open",
      parent: { subscription_details: { subscription: "sub_1" } },
      period_start: 1,
      period_end: 2,
      status_transitions: { paid_at: null },
    };
    const d = deps({ retrieveInvoice: vi.fn(async () => invoice as unknown as Stripe.Invoice) });
    await handleStripeEvent(event("invoice.payment_failed", { id: "in_2" }), d);
    const [, payload] = (d.apply as ReturnType<typeof vi.fn>).mock.calls[0]!;
    expect(payload.invoice).toMatchObject({ payment_status: "failed", status: "open" });
  });
});

describe("entitlements", () => {
  it.each([
    ["active", "active"],
    ["trialing", "active"],
    ["past_due", "active"],
    ["incomplete", "pending"],
    ["unpaid", "inactive"],
    ["paused", "inactive"],
    ["canceled", "expired"],
    ["incomplete_expired", "expired"],
  ] as const)("%s -> %s", (status, expected) => {
    expect(membershipStatusFor(status)).toBe(expected);
  });
});

describe("priceMismatches", () => {
  const plan = { amount_minor: 4900, currency: "usd", billing_interval: "month" as const };
  const price = {
    active: true,
    livemode: false,
    type: "recurring",
    currency: "usd",
    unit_amount: 4900,
    billing_scheme: "per_unit",
    recurring: { interval: "month", interval_count: 1, usage_type: "licensed" },
  } as unknown as Stripe.Price;

  it("accepts an exact match", () => {
    expect(priceMismatches(price, plan)).toEqual([]);
  });

  it("flags amount, currency, interval and mode differences", () => {
    const bad = { ...price, unit_amount: 100, currency: "eur", livemode: true, recurring: { interval: "year", interval_count: 1, usage_type: "licensed" } };
    const problems = priceMismatches(bad as unknown as Stripe.Price, plan);
    expect(problems.join(" ")).toMatch(/interval is year/);
    expect(problems.join(" ")).toMatch(/currency is eur/);
    expect(problems.join(" ")).toMatch(/amount is 100/);
    expect(problems.join(" ")).toMatch(/live mode/);
  });
});

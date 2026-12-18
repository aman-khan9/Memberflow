import { beforeEach, describe, expect, it, vi } from "vitest";

// ---- mocks -----------------------------------------------------------------
const state = {
  plan: null as Record<string, unknown> | null,
  existingSubs: [] as { status: string }[],
  stripeSubs: [] as { status: string }[],
  price: {} as Record<string, unknown>,
  configured: true,
};
const redirect = vi.fn((url: string) => {
  throw Object.assign(new Error("NEXT_REDIRECT"), { url });
});
const createSession = vi.fn(async (params: unknown) => ({ url: "https://checkout.stripe.test/s/1", params }));

vi.mock("next/navigation", () => ({ redirect: (url: string) => redirect(url) }));
vi.mock("@/lib/integrations", () => ({
  isStripeConfigured: () => state.configured,
  isSupabaseAdminConfigured: () => state.configured,
}));
vi.mock("@/lib/auth", () => ({
  requireOrg: async () => ({
    user: { id: "user-1", email: "m@example.test" },
    org: { id: "org-1", currency: "usd", role: "member" },
  }),
}));

/** Minimal chainable query builder resolving to the given result. */
function query(result: () => unknown) {
  const builder: Record<string, unknown> = {};
  for (const m of ["select", "eq", "in", "order", "limit", "upsert"]) builder[m] = () => builder;
  builder.maybeSingle = async () => result();
  builder.single = async () => result();
  builder.then = (resolve: (v: unknown) => unknown) => resolve(result());
  return builder;
}
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (table: string) =>
      table === "membership_plans" ? query(() => ({ data: state.plan })) : query(() => ({ data: state.existingSubs })),
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ from: () => query(() => ({ data: { stripe_customer_id: "cus_1" }, error: null })) }),
}));
vi.mock("@/lib/stripe/server", () => ({
  getStripe: () => ({
    customers: { create: vi.fn() },
    subscriptions: { list: async () => ({ data: state.stripeSubs }) },
    prices: { retrieve: async () => state.price },
    checkout: { sessions: { create: createSession } },
  }),
}));

const { startCheckout } = await import("@/server/billing");

const PLAN_ID = "3f0b6d4e-8a7b-4c1d-9e2f-1a2b3c4d5e6f";
const goodPrice = {
  id: "price_db1",
  active: true,
  livemode: false,
  type: "recurring",
  currency: "usd",
  unit_amount: 4900,
  billing_scheme: "per_unit",
  recurring: { interval: "month", interval_count: 1, usage_type: "licensed" },
};

beforeEach(() => {
  state.plan = {
    id: PLAN_ID,
    organization_id: "org-1",
    name: "Monthly",
    amount_minor: 4900,
    currency: "usd",
    billing_interval: "month",
    stripe_price_id: "price_db1",
    active: true,
  };
  state.existingSubs = [];
  state.stripeSubs = [];
  state.price = { ...goodPrice };
  state.configured = true;
  createSession.mockClear();
  redirect.mockClear();
});

describe("startCheckout authorization", () => {
  it("rejects malformed plan IDs", async () => {
    expect(await startCheckout("not-a-uuid")).toMatchObject({ ok: false });
    expect(createSession).not.toHaveBeenCalled();
  });

  it("rejects plans not visible to the caller's tenant (RLS returns nothing)", async () => {
    state.plan = null;
    expect(await startCheckout(PLAN_ID)).toEqual({ ok: false, error: "That plan isn't available." });
    expect(createSession).not.toHaveBeenCalled();
  });

  it("rejects inactive plans and plans without a linked Stripe price", async () => {
    state.plan = { ...state.plan!, active: false };
    expect((await startCheckout(PLAN_ID)).ok).toBe(false);
    state.plan = { ...state.plan!, active: true, stripe_price_id: null };
    expect((await startCheckout(PLAN_ID)).ok).toBe(false);
    expect(createSession).not.toHaveBeenCalled();
  });

  it("prevents duplicate subscriptions known to the database", async () => {
    state.existingSubs = [{ status: "active" }];
    expect(await startCheckout(PLAN_ID)).toMatchObject({ ok: false, error: expect.stringMatching(/already have a subscription/) });
    expect(createSession).not.toHaveBeenCalled();
  });

  it("prevents duplicates that Stripe knows about before the webhook arrives", async () => {
    state.stripeSubs = [{ status: "incomplete" }];
    expect(await startCheckout(PLAN_ID)).toMatchObject({ ok: false });
    expect(createSession).not.toHaveBeenCalled();
  });

  it("refuses when the linked Stripe price no longer matches the plan", async () => {
    state.price = { ...goodPrice, unit_amount: 100 };
    expect(await startCheckout(PLAN_ID)).toMatchObject({ ok: false, error: expect.stringMatching(/misconfigured/) });
    expect(createSession).not.toHaveBeenCalled();
  });

  it("refuses when Stripe is not configured (no fake success)", async () => {
    state.configured = false;
    expect(await startCheckout(PLAN_ID)).toMatchObject({ ok: false, error: expect.stringMatching(/aren't configured/) });
  });

  it("creates a session from database-resolved price and server-side ownership metadata", async () => {
    await expect(startCheckout(PLAN_ID)).rejects.toThrow("NEXT_REDIRECT");
    expect(redirect).toHaveBeenCalledWith("https://checkout.stripe.test/s/1");
    const params = createSession.mock.calls[0]![0] as Record<string, unknown>;
    expect(params).toMatchObject({
      mode: "subscription",
      customer: "cus_1",
      line_items: [{ price: "price_db1", quantity: 1 }],
      metadata: { organization_id: "org-1", user_id: "user-1", plan_id: PLAN_ID },
      subscription_data: { metadata: { organization_id: "org-1", user_id: "user-1", plan_id: PLAN_ID } },
    });
  });
});

import { describe, expect, it } from "vitest";
import {
  computeMrr,
  growthSeries,
  membershipCounts,
  monthKeys,
  parseRange,
  planDistribution,
  revenueSeries,
  type SubscriptionLite,
} from "@/lib/analytics";

const sub = (over: Partial<SubscriptionLite>): SubscriptionLite => ({
  status: "active",
  unit_amount_minor: 4900,
  quantity: 1,
  billing_interval: "month",
  currency: "usd",
  source: "stripe",
  ...over,
});

describe("computeMrr", () => {
  it("normalises yearly plans to a monthly amount", () => {
    expect(computeMrr([sub({}), sub({ billing_interval: "year", unit_amount_minor: 48000 })], "usd").total).toBe(4900 + 4000);
  });

  it("counts active and past_due only; excludes trialing, canceled and other currencies", () => {
    const mrr = computeMrr(
      [
        sub({ status: "past_due" }),
        sub({ status: "trialing" }),
        sub({ status: "canceled" }),
        sub({ status: "unpaid" }),
        sub({ currency: "eur" }),
      ],
      "usd",
    );
    expect(mrr).toEqual({ total: 4900, stripe: 4900, seed: 0, count: 1 });
  });

  it("separates seeded demo records from Stripe records", () => {
    expect(computeMrr([sub({ source: "seed" }), sub({})], "usd")).toMatchObject({ stripe: 4900, seed: 4900, total: 9800 });
  });

  it("multiplies by quantity and returns zero for no data", () => {
    expect(computeMrr([sub({ quantity: 3 })], "usd").total).toBe(14700);
    expect(computeMrr([], "usd")).toEqual({ total: 0, stripe: 0, seed: 0, count: 0 });
  });
});

describe("membershipCounts", () => {
  it("uses each member's current or latest membership", () => {
    const counts = membershipCounts([
      { user_id: "a", status: "inactive", plan_id: null, created_at: "2026-01-01" },
      { user_id: "a", status: "active", plan_id: null, created_at: "2025-12-01" },
      { user_id: "b", status: "expired", plan_id: null, created_at: "2026-02-01" },
      { user_id: "b", status: "inactive", plan_id: null, created_at: "2026-01-01" },
      { user_id: "c", status: "pending", plan_id: null, created_at: "2026-03-01" },
    ]);
    expect(counts).toEqual({ active: 1, pending: 1, inactive: 0, expired: 1 });
  });
});

describe("series", () => {
  const now = new Date("2026-03-15T00:00:00Z");
  const months = monthKeys(3, now);

  it("builds month keys across a year boundary", () => {
    expect(monthKeys(4, new Date("2026-02-10T00:00:00Z"))).toEqual(["2025-11", "2025-12", "2026-01", "2026-02"]);
  });

  it("accumulates member growth", () => {
    const g = growthSeries(["2025-12-20T00:00:00Z", "2026-01-05T00:00:00Z", "2026-03-31T23:00:00Z"], months);
    expect(g.map((x) => x.members)).toEqual([2, 2, 3]);
  });

  it("sums succeeded payments per month and source, ignoring failures and other currencies", () => {
    const r = revenueSeries(
      [
        { amount_minor: 100, currency: "usd", status: "succeeded", paid_at: "2026-01-02T00:00:00Z", source: "seed" },
        { amount_minor: 200, currency: "usd", status: "succeeded", paid_at: "2026-03-02T00:00:00Z", source: "stripe" },
        { amount_minor: 999, currency: "usd", status: "failed", paid_at: "2026-03-02T00:00:00Z", source: "stripe" },
        { amount_minor: 999, currency: "eur", status: "succeeded", paid_at: "2026-03-02T00:00:00Z", source: "stripe" },
        { amount_minor: 999, currency: "usd", status: "succeeded", paid_at: "2025-06-02T00:00:00Z", source: "stripe" },
      ],
      months,
      "usd",
    );
    expect(r.map(({ stripe, seed }) => [stripe, seed])).toEqual([
      [0, 100],
      [0, 0],
      [200, 0],
    ]);
  });

  it("ranks plan distribution by active memberships", () => {
    const names = new Map([["p1", "Monthly"], ["p2", "Annual"]]);
    expect(
      planDistribution(
        [
          { user_id: "a", status: "active", plan_id: "p2", created_at: "" },
          { user_id: "b", status: "active", plan_id: "p1", created_at: "" },
          { user_id: "c", status: "active", plan_id: "p1", created_at: "" },
          { user_id: "d", status: "expired", plan_id: "p2", created_at: "" },
        ],
        names,
      ),
    ).toEqual([
      { plan: "Monthly", count: 2 },
      { plan: "Annual", count: 1 },
    ]);
  });

  it("parses the range filter safely", () => {
    expect(parseRange("12m")).toBe("12m");
    expect(parseRange("forever")).toBe("6m");
    expect(parseRange(undefined)).toBe("6m");
  });
});

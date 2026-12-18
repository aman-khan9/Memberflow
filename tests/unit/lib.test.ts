import { describe, expect, it } from "vitest";
import { escapeCsvCell, toCsv } from "@/lib/csv";
import { dbErrorMessage } from "@/lib/errors";
import { formatMoney, initials, minorToInput } from "@/lib/format";
import { createRateLimiter } from "@/lib/rate-limit";
import { safeNextPath } from "@/lib/safe-redirect";
import { createOrganizationSchema, inviteSchema, moneyInputSchema, planSchema, signUpSchema } from "@/lib/validation";

describe("csv", () => {
  it("escapes quotes, commas and newlines", () => {
    expect(escapeCsvCell('He said "hi", then left\n')).toBe('"He said ""hi"", then left\n"');
    expect(escapeCsvCell(null)).toBe("");
    expect(escapeCsvCell(42)).toBe("42");
  });

  it.each(["=SUM(A1:A2)", "+1", "-2+3", "@cmd", "\tx", "\rx"])("neutralises formula prefix in %j", (input) => {
    const out = escapeCsvCell(input);
    expect(out.startsWith(`"'`)).toBe(true);
  });

  it("does not alter negative numbers passed as numbers", () => {
    expect(escapeCsvCell(-5)).toBe("-5");
  });

  it("builds a document with CRLF line endings", () => {
    const csv = toCsv([{ a: "x", b: 1 }], [
      { header: "A", value: (r) => r.a },
      { header: "B", value: (r) => r.b },
    ]);
    expect(csv).toBe("A,B\r\nx,1\r\n");
  });
});

describe("safeNextPath", () => {
  it.each([
    ["/members?q=a", "/members?q=a"],
    ["https://evil.test", "/dashboard"],
    ["//evil.test", "/dashboard"],
    ["/\\evil.test", "/dashboard"],
    ["/ok\r\nSet-Cookie: x", "/dashboard"],
    [null, "/dashboard"],
  ])("%j -> %j", (input, expected) => {
    expect(safeNextPath(input)).toBe(expected);
  });
});

describe("rate limiter", () => {
  it("blocks after the limit and resets after the window", () => {
    let t = 0;
    const limiter = createRateLimiter({ limit: 2, windowMs: 1000, now: () => t });
    expect(limiter.check("k").ok).toBe(true);
    expect(limiter.check("k").ok).toBe(true);
    const blocked = limiter.check("k");
    expect(blocked.ok).toBe(false);
    expect(blocked.retryAfterMs).toBe(1000);
    expect(limiter.check("other").ok).toBe(true);
    t = 1000;
    expect(limiter.check("k").ok).toBe(true);
  });
});

describe("validation", () => {
  it("converts money input to minor units", () => {
    expect(moneyInputSchema.parse("49")).toBe(4900);
    expect(moneyInputSchema.parse("49.5")).toBe(4950);
    expect(moneyInputSchema.parse("0.99")).toBe(99);
    expect(moneyInputSchema.safeParse("49.999").success).toBe(false);
    expect(moneyInputSchema.safeParse("-1").success).toBe(false);
    expect(moneyInputSchema.safeParse("1e3").success).toBe(false);
  });

  it("validates plans", () => {
    const ok = planSchema.parse({ name: "Monthly", description: "", amount: "29.00", interval: "month", active: true });
    expect(ok).toEqual({ name: "Monthly", description: null, amount: 2900, interval: "month", active: true });
    expect(planSchema.safeParse({ name: "M", description: "", amount: "1", interval: "week", active: true }).success).toBe(false);
  });

  it("normalises emails and rejects bad roles", () => {
    expect(inviteSchema.parse({ email: "  Ada@Example.TEST ", role: "member" }).email).toBe("ada@example.test");
    expect(inviteSchema.safeParse({ email: "ada@example.test", role: "superuser" }).success).toBe(false);
  });

  it("enforces password strength and slug format", () => {
    expect(signUpSchema.safeParse({ displayName: "A", email: "a@b.co", password: "short1" }).success).toBe(false);
    expect(signUpSchema.safeParse({ displayName: "A", email: "a@b.co", password: "longenoughpass" }).success).toBe(false);
    expect(signUpSchema.safeParse({ displayName: "A", email: "a@b.co", password: "longenough1" }).success).toBe(true);
    expect(createOrganizationSchema.safeParse({ name: "Acme", slug: "Acme Gym" }).success).toBe(false);
    expect(createOrganizationSchema.parse({ name: "Acme", slug: "acme-gym" }).slug).toBe("acme-gym");
  });
});

describe("format", () => {
  it("formats minor units", () => {
    expect(formatMoney(4900, "usd")).toBe("$49.00");
    expect(formatMoney(5000, "jpy")).toBe("¥5,000");
    expect(minorToInput(4950)).toBe("49.50");
  });

  it("derives initials", () => {
    expect(initials("Ada Lovelace", "x@y.z")).toBe("AL");
    expect(initials(null, "sam.doe@example.test")).toBe("SD");
  });
});

describe("dbErrorMessage", () => {
  it("passes through deliberate SQL errors and hides internals", () => {
    expect(dbErrorMessage({ code: "P0001", message: "an organization must keep at least one owner" })).toBe(
      "An organization must keep at least one owner.",
    );
    expect(dbErrorMessage({ code: "23505", message: 'duplicate key value violates unique constraint "organizations_slug_key"' })).toBe(
      "That URL slug is already taken.",
    );
    expect(dbErrorMessage({ code: "XX000", message: "internal: relation secret_table" })).toBe("Something went wrong. Please try again.");
  });
});

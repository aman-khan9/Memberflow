import { afterEach, describe, expect, it, vi } from "vitest";
import { exportFileName, toExportRows } from "../../desktop/src/lib/export-rows";
import type { Views } from "@/lib/supabase/database.types";

const row = (over: Partial<Views<"member_directory">> = {}): Views<"member_directory"> => ({
  organization_id: "o",
  user_id: "u",
  role: "member",
  member_status: "active",
  joined_at: "2026-02-03T10:00:00Z",
  email: "ada@example.test",
  display_name: "Ada",
  notes: null,
  membership_id: null,
  membership_status: null,
  membership_source: null,
  membership_start_at: null,
  membership_end_at: null,
  plan_id: null,
  plan_name: null,
  plan_amount_minor: null,
  plan_currency: null,
  plan_interval: null,
  subscription_status: null,
  cancel_at_period_end: null,
  current_period_end: null,
  ...over,
});

describe("desktop export mapping", () => {
  it("maps directory rows to the Rust command's camelCase shape without private notes", () => {
    const [out] = toExportRows([row({ plan_name: "Monthly", membership_status: "active", notes: "secret" })]);
    expect(out).toEqual({ name: "Ada", email: "ada@example.test", role: "member", plan: "Monthly", membershipStatus: "active", joined: "2026-02-03" });
    expect(JSON.stringify(out)).not.toContain("secret");
  });

  it("uses 'none' and empty strings for missing values", () => {
    expect(toExportRows([row({ display_name: null })])[0]).toMatchObject({ name: "", plan: "", membershipStatus: "none" });
  });

  it("builds a safe file name accepted by the Rust validator", () => {
    expect(exportFileName("alpha-gym", new Date("2026-12-18T00:00:00Z"))).toBe("alpha-gym-members-2026-12-18.csv");
    expect(exportFileName("../../evil", new Date("2026-12-18T00:00:00Z"))).toBe("evil-members-2026-12-18.csv");
    expect(exportFileName("", new Date("2026-12-18T00:00:00Z"))).toMatch(/^[a-z0-9-]+\.csv$/);
  });
});

describe("desktop config", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("accepts a publishable key and refuses secret keys", async () => {
    const { readConfig } = await import("../../desktop/src/lib/config");
    vi.stubEnv("VITE_SUPABASE_URL", "https://abc.supabase.co");
    vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_abcdefghij");
    expect(readConfig()).toEqual({ url: "https://abc.supabase.co", key: "sb_publishable_abcdefghij" });
    vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "sb_" + "secret_abcdefghijkl");
    expect(readConfig()).toBeNull();
    vi.stubEnv("VITE_SUPABASE_URL", "not a url");
    expect(readConfig()).toBeNull();
  });
});

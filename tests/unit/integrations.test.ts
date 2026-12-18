import { afterEach, describe, expect, it, vi } from "vitest";
import { isStripeConfigured, isStripeLiveKey, isSupabaseAdminConfigured } from "@/lib/integrations";

afterEach(() => vi.unstubAllEnvs());

// Fake, key-shaped fixtures assembled at runtime so secret scanners do not flag the source.
const fake = (prefix: string) => [prefix, "51AbCdEfGhIjKlMnOpQrStUv"].join("");
const TEST_KEY = fake("sk_" + "test_");
const LIVE_KEY = fake("sk_" + "live_");
const HOOK = fake("whsec_");

describe("integration detection", () => {
  it("treats placeholder keys as not configured", () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_xxxxxxxxxxxxxxxxxxxx");
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_xxxxxxxxxxxxxxxxxxxx");
    vi.stubEnv("SUPABASE_SECRET_KEY", "sb_secret_xxxxxxxxxxxxxxxxxxxx");
    expect(isStripeConfigured()).toBe(false);
    expect(isSupabaseAdminConfigured()).toBe(false);
  });

  it("accepts realistic test keys", () => {
    vi.stubEnv("STRIPE_SECRET_KEY", TEST_KEY);
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", HOOK);
    expect(isStripeConfigured()).toBe(true);
    expect(isStripeLiveKey()).toBe(false);
  });

  it("refuses live Stripe keys so the demo can never take real payments", () => {
    vi.stubEnv("STRIPE_SECRET_KEY", LIVE_KEY);
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", HOOK);
    expect(isStripeConfigured()).toBe(false);
    expect(isStripeLiveKey()).toBe(true);
  });

  it("requires the webhook secret too", () => {
    vi.stubEnv("STRIPE_SECRET_KEY", TEST_KEY);
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "");
    expect(isStripeConfigured()).toBe(false);
  });
});

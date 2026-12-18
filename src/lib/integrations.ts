/**
 * Detects placeholder configuration so the UI never pretends an integration
 * works when only fake keys are present.
 */
const PLACEHOLDER = /(x{3,}|placeholder|changeme|_ci$)/i;

/**
 * Stripe counts as configured only with a real-looking TEST secret key plus a
 * webhook secret. Live keys are refused on purpose: this demo must never take
 * real payments (REQUIREMENTS: "Do not ... use live payments").
 */
export function isStripeConfigured() {
  const key = process.env.STRIPE_SECRET_KEY ?? "";
  const hook = process.env.STRIPE_WEBHOOK_SECRET ?? "";
  return /^sk_test_[A-Za-z0-9]{16,}$/.test(key) && !PLACEHOLDER.test(key) && /^whsec_[A-Za-z0-9]{16,}$/.test(hook);
}

/** True when a live key is present (billing is then disabled and the UI explains why). */
export function isStripeLiveKey() {
  return (process.env.STRIPE_SECRET_KEY ?? "").startsWith("sk_live_");
}

export function isSupabaseAdminConfigured() {
  const key = process.env.SUPABASE_SECRET_KEY ?? "";
  return key.length > 20 && !PLACEHOLDER.test(key);
}

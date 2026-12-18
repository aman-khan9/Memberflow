import type { MembershipStatus, SubscriptionStatus } from "@/lib/supabase/database.types";

/**
 * How a Stripe subscription status maps to a member's access.
 * Mirrors private.membership_status_for() in the database (keep in sync).
 *
 * - active, trialing: access.
 * - past_due: access kept during Stripe's automatic retry (Smart Retries) window.
 * - incomplete: first payment not confirmed yet → pending, no access.
 * - unpaid, paused: retries exhausted / collection paused → inactive.
 * - canceled, incomplete_expired: ended → expired. With cancel_at_period_end the
 *   subscription stays `active` until the period ends, so access is retained
 *   until the paid entitlement runs out.
 */
export function membershipStatusFor(status: SubscriptionStatus): MembershipStatus {
  switch (status) {
    case "active":
    case "trialing":
    case "past_due":
      return "active";
    case "incomplete":
      return "pending";
    case "unpaid":
    case "paused":
      return "inactive";
    case "canceled":
    case "incomplete_expired":
      return "expired";
  }
}

/** Statuses that block starting another subscription (avoid duplicates). */
export const BLOCKING_SUBSCRIPTION_STATUSES: readonly SubscriptionStatus[] = [
  "active",
  "trialing",
  "past_due",
  "unpaid",
  "incomplete",
  "paused",
];

export function hasAccess(status: SubscriptionStatus) {
  return membershipStatusFor(status) === "active";
}

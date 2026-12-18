import type Stripe from "stripe";

export type PlanTerms = { amount_minor: number; currency: string; billing_interval: "month" | "year" };

/**
 * Verifies that a Stripe price matches a plan exactly before the two are linked.
 * Returns a list of human-readable mismatches (empty = OK).
 */
export function priceMismatches(price: Stripe.Price, plan: PlanTerms): string[] {
  const problems: string[] = [];
  if (!price.active) problems.push("the price is archived");
  if (price.type !== "recurring" || !price.recurring) problems.push("the price is not recurring");
  if (price.livemode) problems.push("the price is in live mode (test mode only)");
  if (price.recurring) {
    if (price.recurring.interval !== plan.billing_interval) {
      problems.push(`interval is ${price.recurring.interval}, plan is ${plan.billing_interval}`);
    }
    if (price.recurring.interval_count !== 1) problems.push("interval count must be 1");
    if (price.recurring.usage_type !== "licensed") problems.push("metered prices are not supported");
  }
  if (price.currency !== plan.currency) problems.push(`currency is ${price.currency}, plan is ${plan.currency}`);
  if (price.billing_scheme !== "per_unit" || price.unit_amount === null) problems.push("only fixed per-unit prices are supported");
  else if (price.unit_amount !== plan.amount_minor) {
    problems.push(`amount is ${price.unit_amount}, plan is ${plan.amount_minor} (minor units)`);
  }
  return problems;
}

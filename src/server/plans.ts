"use server";

import { revalidatePath } from "next/cache";
import { requireOwner, requireStaff } from "@/lib/auth";
import { dbErrorMessage, type ActionResult } from "@/lib/errors";
import { isStripeConfigured, isSupabaseAdminConfigured } from "@/lib/integrations";
import { priceMismatches } from "@/lib/stripe/price-check";
import { getStripe } from "@/lib/stripe/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { fieldErrors, planSchema, stripePriceIdSchema, uuidSchema } from "@/lib/validation";

export type PlanInput = { name: string; description: string; amount: string; interval: "month" | "year"; active: boolean };

function revalidatePlans() {
  revalidatePath("/plans");
  revalidatePath("/portal/plans");
}

export async function savePlan(planId: string | null, input: PlanInput): Promise<ActionResult> {
  const ctx = await requireStaff();
  const parsed = planSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Check the highlighted fields.", fieldErrors: fieldErrors(parsed.error) };
  const { name, description, amount, interval, active } = parsed.data;
  const supabase = await createClient();

  if (planId) {
    const id = uuidSchema.safeParse(planId);
    if (!id.success) return { ok: false, error: "Invalid plan." };
    const { error, count } = await supabase
      .from("membership_plans")
      .update({ name, description, amount_minor: amount, billing_interval: interval, active }, { count: "exact" })
      .eq("id", id.data)
      .eq("organization_id", ctx.org.id);
    if (error) return { ok: false, error: dbErrorMessage(error) };
    if (count === 0) return { ok: false, error: "Plan not found." };
  } else {
    const { error } = await supabase.from("membership_plans").insert({
      organization_id: ctx.org.id,
      name,
      description,
      amount_minor: amount,
      currency: ctx.org.currency,
      billing_interval: interval,
      active,
    });
    if (error) return { ok: false, error: dbErrorMessage(error) };
  }
  revalidatePlans();
  return { ok: true, message: planId ? "Plan updated." : "Plan created." };
}

export async function setPlanActive(planId: string, active: boolean): Promise<ActionResult> {
  const ctx = await requireStaff();
  const id = uuidSchema.safeParse(planId);
  if (!id.success) return { ok: false, error: "Invalid plan." };
  const supabase = await createClient();
  const { error, count } = await supabase
    .from("membership_plans")
    .update({ active }, { count: "exact" })
    .eq("id", id.data)
    .eq("organization_id", ctx.org.id);
  if (error) return { ok: false, error: dbErrorMessage(error) };
  if (count === 0) return { ok: false, error: "Plan not found." };
  revalidatePlans();
  return { ok: true, message: active ? "Plan is now available to members." : "Plan hidden from new sign-ups." };
}

/**
 * Owner-only: associate a plan with a Stripe test-mode price after verifying
 * the price's amount, currency and interval against the plan. The write uses
 * the service-role client because clients have no grant on stripe_price_id.
 */
export async function linkStripePrice(planId: string, priceId: string): Promise<ActionResult> {
  const ctx = await requireOwner();
  if (!isStripeConfigured() || !isSupabaseAdminConfigured()) {
    return { ok: false, error: "Stripe isn't configured on this deployment, so prices can't be linked." };
  }
  const id = uuidSchema.safeParse(planId);
  const price = stripePriceIdSchema.safeParse(priceId);
  if (!id.success) return { ok: false, error: "Invalid plan." };
  if (!price.success) return { ok: false, error: price.error.issues[0]?.message ?? "Invalid price ID." };

  // Read the plan through RLS first: proves the plan belongs to the caller's tenant.
  const supabase = await createClient();
  const { data: plan } = await supabase
    .from("membership_plans")
    .select("id, amount_minor, currency, billing_interval")
    .eq("id", id.data)
    .eq("organization_id", ctx.org.id)
    .maybeSingle();
  if (!plan) return { ok: false, error: "Plan not found." };

  let stripePrice;
  try {
    stripePrice = await getStripe().prices.retrieve(price.data);
  } catch {
    return { ok: false, error: "Stripe couldn't find that price in this account's test mode." };
  }
  const problems = priceMismatches(stripePrice, plan);
  if (problems.length) return { ok: false, error: `This price doesn't match the plan: ${problems.join("; ")}.` };

  const admin = createAdminClient();
  const { error } = await admin
    .from("membership_plans")
    .update({ stripe_price_id: stripePrice.id })
    .eq("id", plan.id)
    .eq("organization_id", ctx.org.id);
  if (error) return { ok: false, error: dbErrorMessage(error, "That price may already be linked to another plan.") };
  revalidatePlans();
  return { ok: true, message: "Stripe price linked. Members can now subscribe to this plan." };
}

export async function unlinkStripePrice(planId: string): Promise<ActionResult> {
  const ctx = await requireOwner();
  if (!isSupabaseAdminConfigured()) return { ok: false, error: "Server credentials are not configured." };
  const id = uuidSchema.safeParse(planId);
  if (!id.success) return { ok: false, error: "Invalid plan." };
  const supabase = await createClient();
  const { data: plan } = await supabase.from("membership_plans").select("id").eq("id", id.data).eq("organization_id", ctx.org.id).maybeSingle();
  if (!plan) return { ok: false, error: "Plan not found." };
  const { error } = await createAdminClient()
    .from("membership_plans")
    .update({ stripe_price_id: null })
    .eq("id", plan.id)
    .eq("organization_id", ctx.org.id);
  if (error) return { ok: false, error: dbErrorMessage(error) };
  revalidatePlans();
  return { ok: true, message: "Stripe price unlinked. Existing subscriptions continue in Stripe." };
}

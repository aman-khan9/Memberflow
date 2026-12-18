"use server";

import { redirect } from "next/navigation";
import { requireOrg, type OrgContext } from "@/lib/auth";
import { publicEnv } from "@/lib/env";
import type { ActionResult } from "@/lib/errors";
import { isStripeConfigured, isSupabaseAdminConfigured } from "@/lib/integrations";
import { BLOCKING_SUBSCRIPTION_STATUSES } from "@/lib/stripe/entitlements";
import { priceMismatches } from "@/lib/stripe/price-check";
import { getStripe } from "@/lib/stripe/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validation";

const NOT_CONFIGURED: ActionResult = {
  ok: false,
  error: "Online payments aren't configured on this deployment. Ask your organization to assign your membership manually.",
};

/**
 * One Stripe customer per (organization, user). The idempotency key makes
 * concurrent first-time checkouts converge on the same Stripe customer, and the
 * primary key on billing_customers makes the mapping write-once.
 */
async function getOrCreateCustomer(ctx: OrgContext): Promise<string> {
  const admin = createAdminClient();
  const existing = await admin
    .from("billing_customers")
    .select("stripe_customer_id")
    .eq("organization_id", ctx.org.id)
    .eq("user_id", ctx.user.id)
    .maybeSingle();
  if (existing.data) return existing.data.stripe_customer_id;

  const customer = await getStripe().customers.create(
    {
      email: ctx.user.email,
      metadata: { organization_id: ctx.org.id, user_id: ctx.user.id },
    },
    { idempotencyKey: `memberflow-customer-${ctx.org.id}-${ctx.user.id}` },
  );
  await admin
    .from("billing_customers")
    .upsert(
      { organization_id: ctx.org.id, user_id: ctx.user.id, stripe_customer_id: customer.id },
      { onConflict: "organization_id,user_id", ignoreDuplicates: true },
    );
  const stored = await admin
    .from("billing_customers")
    .select("stripe_customer_id")
    .eq("organization_id", ctx.org.id)
    .eq("user_id", ctx.user.id)
    .single();
  if (stored.error) throw new Error("Could not record billing customer");
  return stored.data.stripe_customer_id;
}

export async function startCheckout(planId: string): Promise<ActionResult> {
  const ctx = await requireOrg();
  if (!isStripeConfigured() || !isSupabaseAdminConfigured()) return NOT_CONFIGURED;
  const id = uuidSchema.safeParse(planId);
  if (!id.success) return { ok: false, error: "Choose a valid plan." };

  // The price comes from the database (read through RLS), never from the client.
  const supabase = await createClient();
  const { data: plan } = await supabase
    .from("membership_plans")
    .select("id, organization_id, name, amount_minor, currency, billing_interval, stripe_price_id, active")
    .eq("id", id.data)
    .eq("organization_id", ctx.org.id)
    .maybeSingle();
  if (!plan || !plan.active) return { ok: false, error: "That plan isn't available." };
  if (!plan.stripe_price_id) return { ok: false, error: "That plan can't be paid for online yet." };

  const { data: existing } = await supabase
    .from("subscriptions")
    .select("status")
    .eq("organization_id", ctx.org.id)
    .eq("user_id", ctx.user.id)
    .in("status", [...BLOCKING_SUBSCRIPTION_STATUSES]);
  if (existing && existing.length > 0) {
    return { ok: false, error: "You already have a subscription. Change or cancel it from Billing." };
  }

  let url: string | null;
  try {
    const stripe = getStripe();
    const customer = await getOrCreateCustomer(ctx);

    // Webhooks can lag; also ask Stripe directly to avoid duplicate subscriptions.
    const live = await stripe.subscriptions.list({ customer, status: "all", limit: 20 });
    if (live.data.some((s) => (BLOCKING_SUBSCRIPTION_STATUSES as readonly string[]).includes(s.status))) {
      return { ok: false, error: "You already have a subscription in progress. Refresh Billing in a moment." };
    }

    // Defence in depth: the linked price must still match the plan.
    const price = await stripe.prices.retrieve(plan.stripe_price_id);
    if (priceMismatches(price, plan).length) {
      return { ok: false, error: "This plan's price is misconfigured. Please contact the organization." };
    }

    const metadata = { organization_id: ctx.org.id, user_id: ctx.user.id, plan_id: plan.id };
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer,
      client_reference_id: `${ctx.org.id}:${ctx.user.id}`,
      line_items: [{ price: price.id, quantity: 1 }],
      metadata,
      subscription_data: { metadata },
      success_url: `${publicEnv.NEXT_PUBLIC_SITE_URL}/portal/billing?checkout=success`,
      cancel_url: `${publicEnv.NEXT_PUBLIC_SITE_URL}/portal/plans?checkout=canceled`,
    });
    url = session.url;
  } catch {
    return { ok: false, error: "We couldn't start checkout. Please try again." };
  }
  if (!url) return { ok: false, error: "We couldn't start checkout. Please try again." };
  redirect(url);
}

export async function openCustomerPortal(): Promise<ActionResult> {
  const ctx = await requireOrg();
  if (!isStripeConfigured()) return NOT_CONFIGURED;
  const supabase = await createClient();
  const { data: customer } = await supabase
    .from("billing_customers")
    .select("stripe_customer_id")
    .eq("organization_id", ctx.org.id)
    .eq("user_id", ctx.user.id)
    .maybeSingle();
  if (!customer) return { ok: false, error: "You don't have billing details with this organization yet." };

  let url: string;
  try {
    const session = await getStripe().billingPortal.sessions.create({
      customer: customer.stripe_customer_id,
      return_url: `${publicEnv.NEXT_PUBLIC_SITE_URL}/portal/billing`,
    });
    url = session.url;
  } catch {
    return {
      ok: false,
      error: "The billing portal is unavailable. The Stripe Customer Portal may not be configured for this account.",
    };
  }
  redirect(url);
}

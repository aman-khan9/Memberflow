import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { OrgContext } from "@/lib/auth";

/** The signed-in member's own records in the current organization (RLS restricts to own rows). */
export async function loadMyMembership(ctx: OrgContext) {
  const supabase = await createClient();
  const [{ data: membership }, { data: subscription }] = await Promise.all([
    supabase
      .from("memberships")
      .select("id, status, source, start_at, end_at, plan_id")
      .eq("organization_id", ctx.org.id)
      .eq("user_id", ctx.user.id)
      .in("status", ["active", "pending"])
      .maybeSingle(),
    supabase
      .from("subscriptions")
      .select("id, status, cancel_at_period_end, current_period_end, unit_amount_minor, currency, billing_interval, plan_id")
      .eq("organization_id", ctx.org.id)
      .eq("user_id", ctx.user.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  const planId = membership?.plan_id ?? subscription?.plan_id ?? null;
  const { data: plan } = planId
    ? await supabase.from("membership_plans").select("id, name, amount_minor, currency, billing_interval, description").eq("id", planId).maybeSingle()
    : { data: null };
  return { membership, subscription, plan };
}

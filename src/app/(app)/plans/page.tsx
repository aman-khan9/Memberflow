import { Tags } from "lucide-react";
import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { requireStaff } from "@/lib/auth";
import { formatMoney, minorToInput } from "@/lib/format";
import { isStripeConfigured } from "@/lib/integrations";
import { createClient } from "@/lib/supabase/server";
import { PlanActiveToggle, PlanDialog } from "./plan-dialog";
import { StripePriceLink } from "./stripe-price-link";

export const metadata = { title: "Plans" };

export default async function PlansPage() {
  const ctx = await requireStaff();
  const supabase = await createClient();
  const { data: plans, error } = await supabase
    .from("membership_plans")
    .select("*")
    .eq("organization_id", ctx.org.id)
    .order("active", { ascending: false })
    .order("amount_minor");
  if (error) throw new Error("Failed to load plans");
  const stripeReady = isStripeConfigured();

  return (
    <>
      <PageHeader
        title="Plans"
        description={`Recurring membership plans, priced in ${ctx.org.currency.toUpperCase()}.`}
        actions={<PlanDialog currency={ctx.org.currency} />}
      />
      {!stripeReady && (
        <p role="note" className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-900 dark:text-amber-200">
          Stripe isn&apos;t configured on this deployment. You can create plans and assign them manually, but members can&apos;t pay for them online.
        </p>
      )}
      {plans.length === 0 ? (
        <EmptyState icon={Tags} title="No plans yet" description="Create a monthly or annual plan to start assigning memberships." />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {plans.map((plan) => (
            <Card key={plan.id} className={plan.active ? undefined : "opacity-70"}>
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <CardTitle>{plan.name}</CardTitle>
                  {!plan.active && <Badge variant="secondary">Hidden</Badge>}
                </div>
                <CardDescription className="text-xl font-semibold text-foreground">
                  {formatMoney(plan.amount_minor, plan.currency)}
                  <span className="text-sm font-normal text-muted-foreground">/{plan.billing_interval}</span>
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3 text-sm">
                <p className="text-muted-foreground">{plan.description ?? "No description."}</p>
                <StripePriceLink
                  planId={plan.id}
                  priceId={plan.stripe_price_id}
                  canEdit={ctx.isOwner}
                  stripeReady={stripeReady}
                />
              </CardContent>
              <CardFooter className="flex justify-between gap-2">
                <PlanActiveToggle planId={plan.id} active={plan.active} />
                <PlanDialog
                  currency={ctx.org.currency}
                  plan={{
                    id: plan.id,
                    name: plan.name,
                    description: plan.description ?? "",
                    amount: minorToInput(plan.amount_minor),
                    interval: plan.billing_interval,
                    active: plan.active,
                    linked: plan.stripe_price_id !== null,
                  }}
                />
              </CardFooter>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

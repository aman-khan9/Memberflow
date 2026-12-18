import { Check, Tags } from "lucide-react";
import { EmptyState } from "@/components/app/empty-state";
import { Notice } from "@/components/app/notice";
import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { requireOrg } from "@/lib/auth";
import { formatMoney } from "@/lib/format";
import { isStripeConfigured } from "@/lib/integrations";
import { BLOCKING_SUBSCRIPTION_STATUSES } from "@/lib/stripe/entitlements";
import { loadMyMembership } from "@/lib/portal";
import { createClient } from "@/lib/supabase/server";
import { SubscribeButton } from "./subscribe-button";

export const metadata = { title: "Choose a plan" };

export default async function PortalPlansPage({ searchParams }: PageProps<"/portal/plans">) {
  const ctx = await requireOrg();
  const { checkout } = await searchParams;
  const supabase = await createClient();
  const [{ data: plans }, mine] = await Promise.all([
    supabase
      .from("membership_plans")
      .select("id, name, description, amount_minor, currency, billing_interval, stripe_price_id")
      .eq("organization_id", ctx.org.id)
      .eq("active", true)
      .order("amount_minor"),
    loadMyMembership(ctx),
  ]);
  const stripeReady = isStripeConfigured();
  const hasSubscription = !!mine.subscription && BLOCKING_SUBSCRIPTION_STATUSES.includes(mine.subscription.status);

  return (
    <>
      <PageHeader title="Choose a plan" description="Payments run in Stripe test mode. Use card 4242 4242 4242 4242 with any future date and CVC." />
      {checkout === "canceled" && <Notice>Checkout was canceled. You haven&apos;t been charged.</Notice>}
      {hasSubscription && <Notice>You already have a subscription. To change or cancel it, use Billing → Manage billing.</Notice>}
      {!stripeReady && <Notice tone="warning">Online payment isn&apos;t configured on this deployment. Your organization can assign a plan to you manually.</Notice>}
      {!plans?.length ? (
        <EmptyState icon={Tags} title="No plans available" description="This organization hasn't published any plans yet." />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {plans.map((plan) => {
            const current = mine.plan?.id === plan.id && !!mine.membership;
            const payable = stripeReady && !!plan.stripe_price_id;
            return (
              <Card key={plan.id} className={current ? "ring-2 ring-primary" : undefined}>
                <CardHeader>
                  <div className="flex items-start justify-between gap-2">
                    <CardTitle>{plan.name}</CardTitle>
                    {current && <Badge>Current</Badge>}
                  </div>
                  <CardDescription className="text-2xl font-semibold text-foreground">
                    {formatMoney(plan.amount_minor, plan.currency)}
                    <span className="text-sm font-normal text-muted-foreground">/{plan.billing_interval}</span>
                  </CardDescription>
                </CardHeader>
                <CardContent className="text-sm text-muted-foreground">{plan.description ?? "—"}</CardContent>
                <CardFooter>
                  {current ? (
                    <p className="flex items-center gap-1 text-sm"><Check className="size-4" aria-hidden /> Your current plan</p>
                  ) : hasSubscription ? (
                    <p className="text-sm text-muted-foreground">Manage your subscription in Billing.</p>
                  ) : payable ? (
                    <SubscribeButton planId={plan.id} />
                  ) : (
                    <p className="text-sm text-muted-foreground">Online payment unavailable. Ask staff to assign this plan.</p>
                  )}
                </CardFooter>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}

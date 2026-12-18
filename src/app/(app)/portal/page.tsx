import Link from "next/link";
import { ArrowRight, Megaphone } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { MembershipBadge, SubscriptionBadge } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireOrg } from "@/lib/auth";
import { formatDate, formatMoney } from "@/lib/format";
import { loadMyMembership } from "@/lib/portal";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "My membership" };

export default async function PortalPage() {
  const ctx = await requireOrg();
  const { membership, subscription, plan } = await loadMyMembership(ctx);
  const supabase = await createClient();
  const { data: announcements } = await supabase
    .from("announcements")
    .select("id, title, body, published_at")
    .eq("organization_id", ctx.org.id)
    .not("published_at", "is", null)
    .lte("published_at", new Date().toISOString())
    .order("published_at", { ascending: false })
    .limit(3);

  return (
    <>
      <PageHeader title={`Welcome to ${ctx.org.name}`} description="Your membership at a glance." />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Membership</CardTitle>
            <CardDescription>
              {membership?.source === "stripe" ? "Paid subscription, kept in sync with Stripe." : membership ? "Assigned by your organization." : "You don't have an active membership yet."}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <MembershipBadge status={membership?.status ?? null} />
              {subscription && <SubscriptionBadge status={subscription.status} cancelAtPeriodEnd={subscription.cancel_at_period_end} />}
            </div>
            {plan ? (
              <dl className="grid gap-3 text-sm sm:grid-cols-3">
                <div>
                  <dt className="text-muted-foreground">Plan</dt>
                  <dd className="font-medium">{plan.name}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Price</dt>
                  <dd className="font-medium">
                    {formatMoney(plan.amount_minor, plan.currency)}/{plan.billing_interval}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">
                    {subscription?.cancel_at_period_end ? "Access until" : membership?.source === "stripe" ? "Renews" : "Ends"}
                  </dt>
                  <dd className="font-medium">{formatDate(subscription?.current_period_end ?? membership?.end_at) }</dd>
                </div>
              </dl>
            ) : (
              <Button className="self-start" nativeButton={false} render={<Link href="/portal/plans" />}>
                Choose a plan <ArrowRight aria-hidden />
              </Button>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Quick links</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 text-sm">
            <Link className="hover:underline" href="/portal/billing">Payments and invoices</Link>
            <Link className="hover:underline" href="/portal/plans">Plans</Link>
            <Link className="hover:underline" href="/account">Profile and password</Link>
          </CardContent>
        </Card>
      </div>
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>Latest announcements</CardTitle>
          <Link href="/portal/announcements" className="text-sm text-muted-foreground hover:text-foreground">View all</Link>
        </CardHeader>
        <CardContent className="flex flex-col divide-y">
          {announcements?.length ? (
            announcements.map((a) => (
              <article key={a.id} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0">
                <h3 className="font-medium">{a.title}</h3>
                <p className="line-clamp-2 text-sm text-muted-foreground">{a.body}</p>
                <time className="text-xs text-muted-foreground" dateTime={a.published_at ?? undefined}>{formatDate(a.published_at)}</time>
              </article>
            ))
          ) : (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Megaphone className="size-4" aria-hidden /> No announcements yet.
            </p>
          )}
        </CardContent>
      </Card>
    </>
  );
}

import { ExternalLink, Receipt } from "lucide-react";
import { EmptyState } from "@/components/app/empty-state";
import { Notice } from "@/components/app/notice";
import { PageHeader } from "@/components/app/page-header";
import { SubscriptionBadge } from "@/components/app/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireOrg } from "@/lib/auth";
import { formatDate, formatMoney } from "@/lib/format";
import { isStripeConfigured } from "@/lib/integrations";
import { loadMyMembership } from "@/lib/portal";
import { createClient } from "@/lib/supabase/server";
import { ManageBillingButton } from "./manage-billing-button";

export const metadata = { title: "Billing" };

export default async function BillingPage({ searchParams }: PageProps<"/portal/billing">) {
  const ctx = await requireOrg();
  const { checkout } = await searchParams;
  const supabase = await createClient();
  const [{ subscription, plan }, { data: payments }, { data: invoices }, { data: customer }] = await Promise.all([
    loadMyMembership(ctx),
    supabase
      .from("payments")
      .select("id, amount_minor, currency, status, paid_at, created_at, source")
      .eq("organization_id", ctx.org.id)
      .eq("user_id", ctx.user.id)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("invoices")
      .select("id, number, amount_due_minor, amount_paid_minor, currency, status, hosted_invoice_url, created_at, source")
      .eq("organization_id", ctx.org.id)
      .eq("user_id", ctx.user.id)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase.from("billing_customers").select("stripe_customer_id").eq("organization_id", ctx.org.id).eq("user_id", ctx.user.id).maybeSingle(),
  ]);

  return (
    <>
      <PageHeader
        title="Billing"
        description="Your subscription, payments and invoices with this organization."
        actions={customer && isStripeConfigured() ? <ManageBillingButton /> : undefined}
      />
      {checkout === "success" && (
        <Notice tone="success">
          Thanks! Stripe has your payment details. Your membership activates as soon as Stripe confirms the payment to us,
          usually within a few seconds. Refresh this page if it hasn&apos;t updated yet.
        </Notice>
      )}
      <Card>
        <CardHeader>
          <CardTitle>Subscription</CardTitle>
          <CardDescription>Cancel or update your card in Stripe&apos;s secure billing portal. Cancellations take effect at the end of the paid period.</CardDescription>
        </CardHeader>
        <CardContent>
          {subscription ? (
            <dl className="grid gap-3 text-sm sm:grid-cols-4">
              <div>
                <dt className="text-muted-foreground">Status</dt>
                <dd><SubscriptionBadge status={subscription.status} cancelAtPeriodEnd={subscription.cancel_at_period_end} /></dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Plan</dt>
                <dd className="font-medium">{plan?.name ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Amount</dt>
                <dd className="font-medium">{formatMoney(subscription.unit_amount_minor, subscription.currency)}/{subscription.billing_interval}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">{subscription.cancel_at_period_end ? "Access until" : "Current period ends"}</dt>
                <dd className="font-medium">{formatDate(subscription.current_period_end)}</dd>
              </div>
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground">You don&apos;t have a paid subscription.</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Invoices</CardTitle></CardHeader>
        <CardContent>
          {invoices?.length ? (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Number</TableHead>
                    <TableHead>Amount</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead><span className="sr-only">Link</span></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {invoices.map((i) => (
                    <TableRow key={i.id}>
                      <TableCell>{formatDate(i.created_at)}</TableCell>
                      <TableCell>{i.number ?? "—"}{i.source === "seed" && <span className="ml-1 text-xs text-muted-foreground">(demo record)</span>}</TableCell>
                      <TableCell>{formatMoney(i.amount_due_minor, i.currency)}</TableCell>
                      <TableCell className="capitalize">{i.status}</TableCell>
                      <TableCell>
                        {i.hosted_invoice_url && (
                          <a href={i.hosted_invoice_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm hover:underline">
                            View <ExternalLink className="size-3" aria-hidden />
                          </a>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <EmptyState icon={Receipt} title="No invoices" description="Invoices appear here after Stripe bills your subscription." />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Payment history</CardTitle></CardHeader>
        <CardContent>
          {payments?.length ? (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Amount</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Record</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {payments.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell>{formatDate(p.paid_at ?? p.created_at)}</TableCell>
                      <TableCell>{formatMoney(p.amount_minor, p.currency)}</TableCell>
                      <TableCell className="capitalize">{p.status}</TableCell>
                      <TableCell className="text-muted-foreground">{p.source === "seed" ? "Seeded demo record" : "Stripe (test mode)"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No payments yet.</p>
          )}
        </CardContent>
      </Card>
    </>
  );
}

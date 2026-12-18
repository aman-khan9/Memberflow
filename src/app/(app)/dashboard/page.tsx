import Link from "next/link";
import { Activity, CreditCard, UserCheck, Users } from "lucide-react";
import { Notice } from "@/components/app/notice";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  RANGES,
  computeMrr,
  growthSeries,
  membershipCounts,
  monthKeys,
  parseRange,
  planDistribution,
  revenueSeries,
} from "@/lib/analytics";
import { requireStaff } from "@/lib/auth";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { GrowthChart, PlanChart, RevenueChart } from "./charts";

export const metadata = { title: "Dashboard" };

const MAX_AGG_ROWS = 50_000;

async function loadDashboard(orgId: string, months: number) {
  const supabase = await createClient();
  const keys = monthKeys(months, new Date());
  const since = `${keys[0]}-01T00:00:00Z`;
  // Staff can read every row of their tenant; RLS still scopes these to the organization.
  const [members, memberships, subs, payments, plans, recentPayments, activity] = await Promise.all([
    // Aggregates must see every row: page past PostgREST's max_rows cap.
    fetchAll((f, t) => supabase.from("organization_members").select("user_id, role, status, joined_at").eq("organization_id", orgId).neq("status", "removed").order("user_id").range(f, t), { max: MAX_AGG_ROWS }),
    fetchAll((f, t) => supabase.from("memberships").select("id, user_id, status, plan_id, created_at").eq("organization_id", orgId).order("id").range(f, t), { max: MAX_AGG_ROWS }),
    fetchAll((f, t) => supabase.from("subscriptions").select("id, status, unit_amount_minor, quantity, billing_interval, currency, source").eq("organization_id", orgId).order("id").range(f, t), { max: MAX_AGG_ROWS }),
    fetchAll((f, t) => supabase.from("payments").select("id, amount_minor, currency, status, paid_at, source").eq("organization_id", orgId).gte("paid_at", since).order("id").range(f, t), { max: MAX_AGG_ROWS }),
    supabase.from("membership_plans").select("id, name").eq("organization_id", orgId),
    supabase
      .from("payments")
      .select("id, user_id, amount_minor, currency, status, paid_at, source")
      .eq("organization_id", orgId)
      .not("paid_at", "is", null)
      .order("paid_at", { ascending: false })
      .limit(6),
    supabase.from("audit_logs").select("id, action, metadata, created_at").eq("organization_id", orgId).order("created_at", { ascending: false }).limit(8),
  ]);
  if (members.error || memberships.error || subs.error || payments.error) throw new Error("Failed to load dashboard");

  const userIds = [...new Set((recentPayments.data ?? []).map((p) => p.user_id))];
  const { data: names } = userIds.length
    ? await supabase.from("profiles").select("id, display_name, email").in("id", userIds)
    : { data: [] };
  const truncated = members.truncated || memberships.truncated || subs.truncated || payments.truncated;
  return { keys, truncated, members: members.rows, memberships: memberships.rows, subs: subs.rows, payments: payments.rows, plans: plans.data ?? [], recentPayments: recentPayments.data ?? [], activity: activity.data ?? [], names: names ?? [] };
}

function Stat({ label, value, hint, icon: Icon }: { label: string; value: string; hint?: string; icon: typeof Users }) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between pb-0">
        <CardDescription>{label}</CardDescription>
        <Icon className="size-4 text-muted-foreground" aria-hidden />
      </CardHeader>
      <CardContent>
        <p className="text-2xl font-semibold tabular-nums">{value}</p>
        {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
      </CardContent>
    </Card>
  );
}

function TableView({ caption, head, rows }: { caption: string; head: string[]; rows: (string | number)[][] }) {
  return (
    <details className="mt-3 text-sm">
      <summary className="cursor-pointer text-muted-foreground hover:text-foreground">View as table</summary>
      <Table className="mt-2">
        <caption className="sr-only">{caption}</caption>
        <TableHeader>
          <TableRow>{head.map((h) => <TableHead key={h}>{h}</TableHead>)}</TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r, i) => (
            <TableRow key={i}>{r.map((c, j) => <TableCell key={j} className="tabular-nums">{c}</TableCell>)}</TableRow>
          ))}
        </TableBody>
      </Table>
    </details>
  );
}

function prettyAction(action: string) {
  return action.replace(".", " ").replace(/_/g, " ");
}

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const ctx = await requireStaff();
  const range = parseRange((await searchParams).range);
  const data = await loadDashboard(ctx.org.id, RANGES[range]);
  const currency = ctx.org.currency;

  const memberRows = data.members.filter((m) => m.role === "member" && m.status === "active");
  const counts = membershipCounts(data.memberships);
  const mrr = computeMrr(data.subs, currency);
  const growth = growthSeries(memberRows.map((m) => m.joined_at), data.keys);
  const revenue = revenueSeries(data.payments, data.keys, currency);
  const planNames = new Map(data.plans.map((p) => [p.id, p.name]));
  const distribution = planDistribution(data.memberships, planNames);
  const nameOf = new Map(data.names.map((n) => [n.id, n.display_name ?? n.email]));
  const revenueTotal = revenue.reduce((sum, r) => sum + r.stripe + r.seed, 0);

  return (
    <>
      <PageHeader
        title="Dashboard"
        description={`${ctx.org.name} · figures in ${currency.toUpperCase()}`}
        actions={
          <nav aria-label="Date range" className="inline-flex rounded-lg border p-0.5">
            {(Object.keys(RANGES) as (keyof typeof RANGES)[]).map((key) => (
              <Link
                key={key}
                href={`/dashboard?range=${key}`}
                aria-current={key === range ? "page" : undefined}
                className={cn(
                  "rounded-md px-3 py-1 text-sm transition-colors",
                  key === range ? "bg-muted font-medium" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {RANGES[key]} months
              </Link>
            ))}
          </nav>
        }
      />

      {data.truncated && (
        <Notice tone="warning">This organization has more records than the dashboard reads ({MAX_AGG_ROWS.toLocaleString("en-US")} per table), so these figures are incomplete.</Notice>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Total members" value={String(memberRows.length)} hint="Active people with the member role" icon={Users} />
        <Stat label="Active memberships" value={String(counts.active)} hint={`${counts.pending} pending`} icon={UserCheck} />
        <Stat label="Expired memberships" value={String(counts.expired)} hint={`${counts.inactive} inactive`} icon={Activity} />
        <Stat
          label="Monthly recurring revenue"
          value={formatMoney(mrr.total, currency)}
          hint={mrr.seed > 0 ? `${formatMoney(mrr.stripe, currency)} Stripe · ${formatMoney(mrr.seed, currency)} seeded demo` : `${mrr.count} billing subscriptions`}
          icon={CreditCard}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Membership growth</CardTitle>
            <CardDescription>Members at the end of each month</CardDescription>
          </CardHeader>
          <CardContent>
            <GrowthChart data={growth} />
            <TableView caption="Membership growth" head={["Month", "Members"]} rows={growth.map((g) => [g.label, g.members])} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Revenue</CardTitle>
            <CardDescription>{formatMoney(revenueTotal, currency)} in succeeded payments over {RANGES[range]} months</CardDescription>
          </CardHeader>
          <CardContent>
            {revenueTotal === 0 ? (
              <p className="py-16 text-center text-sm text-muted-foreground">No payments in this period.</p>
            ) : (
              <RevenueChart data={revenue} currency={currency} />
            )}
            <TableView
              caption="Revenue by month"
              head={["Month", "Stripe", "Seeded", "Total"]}
              rows={revenue.map((r) => [r.label, formatMoney(r.stripe, currency), formatMoney(r.seed, currency), formatMoney(r.stripe + r.seed, currency)])}
            />
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Plan distribution</CardTitle>
            <CardDescription>Active memberships per plan</CardDescription>
          </CardHeader>
          <CardContent>
            {distribution.length ? <PlanChart data={distribution} /> : <p className="py-8 text-center text-sm text-muted-foreground">No active memberships.</p>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Recent payments</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col divide-y text-sm">
            {data.recentPayments.length ? (
              data.recentPayments.map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{nameOf.get(p.user_id) ?? "Member"}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatDate(p.paid_at)} · {p.source === "seed" ? "seeded demo" : "Stripe test"} · {p.status}
                    </p>
                  </div>
                  <span className="tabular-nums">{formatMoney(p.amount_minor, p.currency)}</span>
                </div>
              ))
            ) : (
              <p className="text-muted-foreground">No payments yet.</p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Recent activity</CardTitle>
            <Link href="/audit" className="text-sm text-muted-foreground hover:text-foreground">Audit log</Link>
          </CardHeader>
          <CardContent className="flex flex-col divide-y text-sm">
            {data.activity.length ? (
              data.activity.map((a) => (
                <div key={a.id} className="py-2 first:pt-0 last:pb-0">
                  <p className="capitalize">{prettyAction(a.action)}</p>
                  <p className="text-xs text-muted-foreground">{formatDateTime(a.created_at)}</p>
                </div>
              ))
            ) : (
              <p className="text-muted-foreground">No activity yet.</p>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}

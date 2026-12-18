import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { MemberStatusBadge, MembershipBadge, RoleBadge, SubscriptionBadge } from "@/components/app/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireStaff } from "@/lib/auth";
import { formatDate, formatMoney } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validation";
import { MemberAdminActions } from "./member-admin-actions";
import { MembershipControls } from "./membership-controls";
import { NotesForm } from "./notes-form";

export const metadata = { title: "Member" };

export default async function MemberDetailPage({ params }: PageProps<"/members/[userId]">) {
  const ctx = await requireStaff();
  const { userId } = await params;
  if (!uuidSchema.safeParse(userId).success) notFound();

  const supabase = await createClient();
  const [{ data: member }, { data: history }, { data: plans }, { data: payments }, { data: subscriptions }] = await Promise.all([
    supabase.from("member_directory").select("*").eq("organization_id", ctx.org.id).eq("user_id", userId).maybeSingle(),
    supabase
      .from("memberships")
      .select("id, plan_id, status, source, start_at, end_at, created_at")
      .eq("organization_id", ctx.org.id)
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(20),
    supabase.from("membership_plans").select("id, name, amount_minor, currency, billing_interval, active").eq("organization_id", ctx.org.id).order("name"),
    supabase
      .from("payments")
      .select("id, amount_minor, currency, status, paid_at, source")
      .eq("organization_id", ctx.org.id)
      .eq("user_id", userId)
      .order("paid_at", { ascending: false, nullsFirst: false })
      .limit(10),
    supabase
      .from("subscriptions")
      .select("id, status, cancel_at_period_end, current_period_end, source")
      .eq("organization_id", ctx.org.id)
      .eq("user_id", userId)
      .order("created_at", { ascending: false }),
  ]);
  if (!member) notFound();

  const planName = new Map((plans ?? []).map((p) => [p.id, p.name]));
  const governing = (subscriptions ?? []).some(
    (s) => s.source === "stripe" && ["active", "trialing", "past_due", "unpaid", "incomplete"].includes(s.status),
  );
  const latest = history?.[0] ?? null;
  const isSelf = member.user_id === ctx.user.id;
  // Administrators may only manage people with the member role.
  const canManage = !isSelf && (ctx.isOwner || member.role === "member");

  return (
    <>
      <Link href="/members" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Members
      </Link>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{member.display_name ?? member.email}</h1>
          <p className="text-sm text-muted-foreground">
            {member.email} · joined {formatDate(member.joined_at)}
          </p>
        </div>
        <div className="flex gap-2">
          <RoleBadge role={member.role} />
          <MemberStatusBadge status={member.member_status} />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Membership</CardTitle>
            <CardDescription>
              {governing
                ? "Managed by a paid Stripe subscription. Manual changes are disabled."
                : "Assign a plan or change the status of a manual (non-paid) membership."}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <MembershipBadge status={member.membership_status} />
              {member.plan_name && (
                <span>
                  {member.plan_name}
                  {member.plan_amount_minor !== null && member.plan_currency && member.plan_interval && (
                    <span className="text-muted-foreground">
                      {" "}
                      · {formatMoney(member.plan_amount_minor, member.plan_currency)}/{member.plan_interval}
                    </span>
                  )}
                </span>
              )}
              {member.membership_end_at && <span className="text-muted-foreground">· ends {formatDate(member.membership_end_at)}</span>}
              {member.subscription_status && (
                <SubscriptionBadge status={member.subscription_status} cancelAtPeriodEnd={member.cancel_at_period_end} />
              )}
            </div>
            <MembershipControls
              userId={member.user_id}
              plans={(plans ?? []).filter((p) => p.active).map((p) => ({ id: p.id, name: p.name }))}
              latest={latest ? { id: latest.id, status: latest.status, source: latest.source } : null}
              disabled={governing || member.member_status !== "active"}
            />
            {history && history.length > 0 && (
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Plan</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Source</TableHead>
                      <TableHead>Start</TableHead>
                      <TableHead>End</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {history.map((m) => (
                      <TableRow key={m.id}>
                        <TableCell>{(m.plan_id && planName.get(m.plan_id)) ?? "—"}</TableCell>
                        <TableCell>
                          <MembershipBadge status={m.status} />
                        </TableCell>
                        <TableCell className="capitalize">{m.source}</TableCell>
                        <TableCell>{formatDate(m.start_at)}</TableCell>
                        <TableCell>{formatDate(m.end_at)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Access</CardTitle>
              <CardDescription>
                {isSelf ? "You can't change your own role or status here." : canManage ? "Role and account status." : "Only owners can manage administrators and owners."}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <MemberAdminActions
                userId={member.user_id}
                name={member.display_name ?? member.email}
                role={member.role}
                status={member.member_status}
                canChangeRole={ctx.isOwner}
                canManage={canManage}
                isSelf={isSelf}
              />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Private notes</CardTitle>
              <CardDescription>Visible to owners and administrators only.</CardDescription>
            </CardHeader>
            <CardContent>
              <NotesForm userId={member.user_id} initialNotes={member.notes ?? ""} />
            </CardContent>
          </Card>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Recent payments</CardTitle>
        </CardHeader>
        <CardContent>
          {payments && payments.length > 0 ? (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Amount</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Source</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {payments.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell>{formatDate(p.paid_at)}</TableCell>
                      <TableCell>{formatMoney(p.amount_minor, p.currency)}</TableCell>
                      <TableCell className="capitalize">{p.status}</TableCell>
                      <TableCell>{p.source === "seed" ? "Seeded demo record" : "Stripe (test mode)"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No payments recorded.</p>
          )}
        </CardContent>
      </Card>
    </>
  );
}

import { useEffect, useState } from "react";
import { computeMrr, membershipCounts } from "@/lib/analytics";
import { formatMoney } from "@/lib/format";
import { fetchAll } from "@/lib/supabase/fetch-all";
import type { Client } from "../lib/supabase";
import { Muted, Stat } from "../ui";
import type { Org } from "./Shell";
import { MembershipView } from "./MembershipView";

type Summary = { members: number; active: number; expired: number; mrr: ReturnType<typeof computeMrr> };

export function DashboardView({ client, org, userId }: { client: Client; org: Org; userId: string }) {
  const staff = org.role !== "member";
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!staff) return;
    (async () => {
      const [members, memberships, subs] = await Promise.all([
        fetchAll((f, t) => client.from("organization_members").select("user_id, role, status").eq("organization_id", org.id).order("user_id").range(f, t), { max: 50_000 }),
        fetchAll((f, t) => client.from("memberships").select("id, user_id, status, plan_id, created_at").eq("organization_id", org.id).order("id").range(f, t), { max: 50_000 }),
        fetchAll((f, t) => client.from("subscriptions").select("id, status, unit_amount_minor, quantity, billing_interval, currency, source").eq("organization_id", org.id).order("id").range(f, t), { max: 50_000 }),
      ]);
      if (members.error || memberships.error || subs.error) return setError(true);
      const counts = membershipCounts(memberships.rows);
      setSummary({
        members: members.rows.filter((m) => m.role === "member" && m.status === "active").length,
        active: counts.active,
        expired: counts.expired,
        mrr: computeMrr(subs.rows, org.currency),
      });
    })();
  }, [client, org.id, org.currency, staff]);

  if (!staff) return <MembershipView client={client} org={org} userId={userId} />;
  if (error) return <p role="alert" className="text-red-600">Couldn&apos;t load the dashboard.</p>;
  if (!summary) return <Muted>Loading…</Muted>;

  return (
    <>
      <h1 className="text-xl font-semibold">{org.name}</h1>
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Stat label="Total members" value={String(summary.members)} />
        <Stat label="Active memberships" value={String(summary.active)} />
        <Stat label="Expired memberships" value={String(summary.expired)} />
        <Stat
          label="Monthly recurring revenue"
          value={formatMoney(summary.mrr.total, org.currency)}
          hint={summary.mrr.seed ? `includes ${formatMoney(summary.mrr.seed, org.currency)} seeded demo` : undefined}
        />
      </div>
      <Muted>Figures are calculated from the same records and rules as the web dashboard.</Muted>
    </>
  );
}

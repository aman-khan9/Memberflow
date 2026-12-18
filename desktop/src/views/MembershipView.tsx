import { useEffect, useState } from "react";
import { formatDate, formatMoney } from "@/lib/format";
import type { Client } from "../lib/supabase";
import { Card, Muted } from "../ui";
import type { Org } from "./Shell";

type Info = {
  status: string | null;
  plan: { name: string; amount_minor: number; currency: string; billing_interval: string } | null;
  endsAt: string | null;
  subscription: string | null;
};

export function MembershipView({ client, org, userId }: { client: Client; org: Org; userId: string }) {
  const [info, setInfo] = useState<Info | null>(null);

  useEffect(() => {
    (async () => {
      const [{ data: m }, { data: s }] = await Promise.all([
        client.from("memberships").select("status, plan_id, end_at").eq("organization_id", org.id).eq("user_id", userId).in("status", ["active", "pending"]).maybeSingle(),
        client.from("subscriptions").select("status, current_period_end").eq("organization_id", org.id).eq("user_id", userId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
      ]);
      const { data: plan } = m?.plan_id
        ? await client.from("membership_plans").select("name, amount_minor, currency, billing_interval").eq("id", m.plan_id).maybeSingle()
        : { data: null };
      setInfo({ status: m?.status ?? null, plan, endsAt: s?.current_period_end ?? m?.end_at ?? null, subscription: s?.status ?? null });
    })();
  }, [client, org.id, userId]);

  if (!info) return <Muted>Loading…</Muted>;
  return (
    <>
      <h1 className="text-xl font-semibold">My membership · {org.name}</h1>
      <Card>
        {info.status ? (
          <dl className="grid grid-cols-2 gap-4 text-sm">
            <div><dt className="text-[var(--muted)]">Status</dt><dd className="font-medium capitalize">{info.status}</dd></div>
            <div><dt className="text-[var(--muted)]">Plan</dt><dd className="font-medium">{info.plan?.name ?? "—"}</dd></div>
            <div><dt className="text-[var(--muted)]">Price</dt><dd className="font-medium">{info.plan ? `${formatMoney(info.plan.amount_minor, info.plan.currency)}/${info.plan.billing_interval}` : "—"}</dd></div>
            <div><dt className="text-[var(--muted)]">Renews / ends</dt><dd className="font-medium">{formatDate(info.endsAt)}</dd></div>
            {info.subscription && <div><dt className="text-[var(--muted)]">Stripe subscription</dt><dd className="font-medium">{info.subscription.replace("_", " ")}</dd></div>}
          </dl>
        ) : (
          <Muted>No active membership. Choose a plan in the web portal.</Muted>
        )}
      </Card>
    </>
  );
}

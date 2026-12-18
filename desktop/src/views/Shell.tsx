import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import type { OrgRole } from "@/lib/supabase/database.types";
import type { Preferences } from "../lib/native";
import type { Client } from "../lib/supabase";
import { Button } from "../ui";
import { ActivityView } from "./ActivityView";
import { DashboardView } from "./DashboardView";
import { MembersView } from "./MembersView";
import { MembershipView } from "./MembershipView";
import { PreferencesView } from "./PreferencesView";

export type Org = { id: string; name: string; slug: string; currency: string; role: OrgRole };
type Tab = "dashboard" | "members" | "membership" | "activity" | "preferences";

type Props = { client: Client; session: Session; prefs: Preferences; onPrefsChange: (p: Preferences) => Promise<void> };

export function Shell({ client, session, prefs, onPrefsChange }: Props) {
  const [orgs, setOrgs] = useState<Org[] | null>(null);
  const [orgId, setOrgId] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("dashboard");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      // RLS: a user only sees their own organization_members rows and organizations they belong to.
      const { data: memberships, error: e1 } = await client
        .from("organization_members")
        .select("organization_id, role")
        .eq("user_id", session.user.id)
        .eq("status", "active");
      if (e1) return setError("Couldn't load your organizations.");
      const ids = (memberships ?? []).map((m) => m.organization_id);
      const { data: rows } = ids.length ? await client.from("organizations").select("id, name, slug, currency").in("id", ids) : { data: [] };
      const roles = new Map((memberships ?? []).map((m) => [m.organization_id, m.role]));
      const list = (rows ?? []).map((o) => ({ ...o, role: roles.get(o.id) ?? ("member" as const) }));
      setOrgs(list);
      setOrgId(list.find((o) => o.id === prefs.lastOrganizationId)?.id ?? list[0]?.id ?? null);
    })();
    // prefs.lastOrganizationId only seeds the initial choice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, session.user.id]);

  const org = orgs?.find((o) => o.id === orgId) ?? null;
  const staff = org?.role === "owner" || org?.role === "admin";
  const tabs: { id: Tab; label: string; staffOnly?: boolean }[] = [
    { id: "dashboard", label: "Dashboard" },
    { id: "members", label: "Member directory", staffOnly: true },
    { id: "membership", label: "My membership" },
    { id: "activity", label: "Recent activity", staffOnly: true },
    { id: "preferences", label: "Preferences" },
  ];

  if (error) return <p role="alert" className="p-6 text-red-600">{error}</p>;
  if (!orgs) return <p className="p-6 text-[var(--muted)]">Loading…</p>;

  return (
    <div className="flex min-h-screen">
      <aside className="flex w-60 shrink-0 flex-col gap-4 border-r border-[var(--line)] bg-[var(--soft)] p-4">
        <p className="font-semibold">MemberFlow</p>
        {orgs.length > 0 ? (
          <label className="flex flex-col gap-1 text-xs text-[var(--muted)]">
            Organization
            <select
              className="rounded-lg border border-[var(--line)] bg-[var(--bg)] px-2 py-1.5 text-sm text-[var(--fg)]"
              value={orgId ?? ""}
              onChange={(e) => {
                setOrgId(e.target.value);
                void onPrefsChange({ ...prefs, lastOrganizationId: e.target.value });
              }}
            >
              {orgs.map((o) => (
                <option key={o.id} value={o.id}>{o.name} ({o.role})</option>
              ))}
            </select>
          </label>
        ) : null}
        <nav aria-label="Main" className="flex flex-col gap-1">
          {tabs
            .filter((t) => !t.staffOnly || staff)
            .map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                aria-current={tab === t.id ? "page" : undefined}
                className={`rounded-lg px-3 py-2 text-left text-sm ${tab === t.id ? "bg-[var(--bg)] font-medium" : "text-[var(--muted)] hover:text-[var(--fg)]"}`}
              >
                {t.label}
              </button>
            ))}
        </nav>
        <div className="mt-auto flex flex-col gap-2 text-xs text-[var(--muted)]">
          <span className="truncate">{session.user.email}</span>
          <Button variant="ghost" onClick={() => void client.auth.signOut()}>Sign out</Button>
        </div>
      </aside>
      <main className="flex min-w-0 flex-1 flex-col gap-6 p-6">
        {!org ? (
          <p className="text-[var(--muted)]">You don&apos;t belong to an organization yet. Create one or accept an invitation in the web app.</p>
        ) : tab === "dashboard" ? (
          <DashboardView client={client} org={org} userId={session.user.id} />
        ) : tab === "members" && staff ? (
          <MembersView client={client} org={org} pageSize={prefs.pageSize} />
        ) : tab === "membership" ? (
          <MembershipView client={client} org={org} userId={session.user.id} />
        ) : tab === "activity" && staff ? (
          <ActivityView client={client} org={org} />
        ) : (
          <PreferencesView prefs={prefs} onChange={onPrefsChange} />
        )}
      </main>
    </div>
  );
}

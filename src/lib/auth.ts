import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { OrgRole } from "@/lib/supabase/database.types";

export const ORG_COOKIE = "mf_org";

export type SessionUser = { id: string; email: string };
export type OrgSummary = { id: string; name: string; slug: string; currency: string; isDemo: boolean; role: OrgRole };
export type OrgContext = {
  user: SessionUser;
  orgs: OrgSummary[];
  org: OrgSummary;
  isStaff: boolean;
  isOwner: boolean;
};

/** Verified user for this request (JWT verified via getClaims), or null. */
export const getUser = cache(async (): Promise<SessionUser | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims?.sub) return null;
  return { id: data.claims.sub, email: String(data.claims.email ?? "") };
});

export async function requireUser(): Promise<SessionUser> {
  const user = await getUser();
  if (!user) redirect("/login");
  return user;
}

/** Organizations the user actively belongs to, read through RLS. */
export const getUserOrgs = cache(async (userId: string): Promise<OrgSummary[]> => {
  const supabase = await createClient();
  const { data: memberships, error } = await supabase
    .from("organization_members")
    .select("organization_id, role")
    .eq("user_id", userId)
    .eq("status", "active");
  if (error) throw new Error("Failed to load organizations");
  if (!memberships?.length) return [];

  const { data: orgs, error: orgError } = await supabase
    .from("organizations")
    .select("id, name, slug, currency, is_demo")
    .in(
      "id",
      memberships.map((m) => m.organization_id),
    )
    .order("name");
  if (orgError) throw new Error("Failed to load organizations");

  const roleByOrg = new Map(memberships.map((m) => [m.organization_id, m.role]));
  return (orgs ?? []).map((o) => ({
    id: o.id,
    name: o.name,
    slug: o.slug,
    currency: o.currency,
    isDemo: o.is_demo,
    role: roleByOrg.get(o.id) ?? "member",
  }));
});

/**
 * Resolves the active organization from the `mf_org` cookie. The cookie is
 * only a preference: it is honoured only if the user is an active member
 * (verified through RLS on every request).
 */
export const getOrgContext = cache(async (): Promise<OrgContext | null> => {
  const user = await getUser();
  if (!user) return null;
  const orgs = await getUserOrgs(user.id);
  if (!orgs.length) return null;
  const preferred = (await cookies()).get(ORG_COOKIE)?.value;
  const org = orgs.find((o) => o.id === preferred) ?? orgs[0]!;
  return { user, orgs, org, isStaff: org.role !== "member", isOwner: org.role === "owner" };
});

export async function requireOrg(): Promise<OrgContext> {
  await requireUser();
  const ctx = await getOrgContext();
  if (!ctx) redirect("/onboarding");
  return ctx;
}

export async function requireStaff(): Promise<OrgContext> {
  const ctx = await requireOrg();
  if (!ctx.isStaff) redirect("/portal");
  return ctx;
}

export async function requireOwner(): Promise<OrgContext> {
  const ctx = await requireOrg();
  if (!ctx.isOwner) redirect(ctx.isStaff ? "/dashboard" : "/portal");
  return ctx;
}

/** Where a user should land after signing in. */
export function homeFor(ctx: OrgContext | null) {
  if (!ctx) return "/onboarding";
  return ctx.isStaff ? "/dashboard" : "/portal";
}

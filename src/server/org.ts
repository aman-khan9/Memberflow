"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ORG_COOKIE, getUserOrgs, requireOwner, requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { dbErrorMessage, type ActionResult } from "@/lib/errors";
import { inviteLimiter } from "@/lib/rate-limit";
import { clientIp } from "@/lib/request";
import { createOrganizationSchema, fieldErrors, organizationSettingsSchema, uuidSchema } from "@/lib/validation";

async function setOrgCookie(orgId: string) {
  (await cookies()).set(ORG_COOKIE, orgId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
}

export async function createOrganization(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  await requireUser();
  const parsed = createOrganizationSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: "Check the highlighted fields.", fieldErrors: fieldErrors(parsed.error) };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_organization", { p_name: parsed.data.name, p_slug: parsed.data.slug });
  if (error || !data) return { ok: false, error: dbErrorMessage(error) };
  await setOrgCookie(data);
  redirect("/dashboard");
}

export async function switchOrganization(orgId: string) {
  const user = await requireUser();
  const id = uuidSchema.safeParse(orgId);
  if (!id.success) return;
  const orgs = await getUserOrgs(user.id);
  const target = orgs.find((o) => o.id === id.data);
  if (!target) return; // Not a member: ignore silently, the cookie is only a preference.
  await setOrgCookie(target.id);
  redirect(target.role === "member" ? "/portal" : "/dashboard");
}

export async function acceptInvitation(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  await requireUser();
  if (!inviteLimiter.check(`accept:${await clientIp()}`).ok) {
    return { ok: false, error: "Too many attempts. Wait a minute and try again." };
  }
  const token = z.string().min(32).max(128).safeParse(formData.get("token"));
  if (!token.success) return { ok: false, error: "This invitation link is invalid." };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("accept_invitation", { p_token: token.data });
  if (error || !data) return { ok: false, error: dbErrorMessage(error, "This invitation could not be accepted.") };
  await setOrgCookie(data);
  redirect("/dashboard");
}

export async function updateOrganizationSettings(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await requireOwner();
  const parsed = organizationSettingsSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: "Check the highlighted fields.", fieldErrors: fieldErrors(parsed.error) };

  const supabase = await createClient();
  const { data: current } = await supabase.from("organizations").select("settings").eq("id", ctx.org.id).single();
  const base = current?.settings && typeof current.settings === "object" && !Array.isArray(current.settings) ? current.settings : {};
  const { error, count } = await supabase
    .from("organizations")
    .update(
      {
        name: parsed.data.name,
        settings: { ...base, contact_email: parsed.data.contactEmail, description: parsed.data.description },
      },
      { count: "exact" },
    )
    .eq("id", ctx.org.id);
  if (error) return { ok: false, error: dbErrorMessage(error) };
  if (count === 0) return { ok: false, error: "You don't have permission to change these settings." };
  revalidatePath("/", "layout");
  return { ok: true, message: "Settings saved." };
}

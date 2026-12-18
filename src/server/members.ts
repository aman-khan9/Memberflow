"use server";

import { createHash, randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireStaff } from "@/lib/auth";
import { publicEnv } from "@/lib/env";
import { dbErrorMessage, type ActionResult } from "@/lib/errors";
import { inviteLimiter } from "@/lib/rate-limit";
import { createClient } from "@/lib/supabase/server";
import { fieldErrors, inviteSchema, memberNotesSchema, roleSchema, uuidSchema } from "@/lib/validation";

/*
 * Every action derives the organization from the server-side context (never
 * from the client) and the SQL functions re-check the caller's role, so a
 * forged request cannot act on another tenant or exceed the caller's role.
 */

function revalidateMember(userId?: string) {
  revalidatePath("/members");
  if (userId) revalidatePath(`/members/${userId}`);
  revalidatePath("/dashboard");
}

export async function inviteMember(input: { email: string; role: string }): Promise<ActionResult<{ link: string }>> {
  const ctx = await requireStaff();
  if (!inviteLimiter.check(`invite:${ctx.user.id}`).ok) {
    return { ok: false, error: "Too many invitations in a short time. Wait a minute." };
  }
  const parsed = inviteSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Check the highlighted fields.", fieldErrors: fieldErrors(parsed.error) };

  const token = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(token, "utf8").digest("hex");

  const supabase = await createClient();
  const { error } = await supabase.rpc("create_invitation", {
    p_org: ctx.org.id,
    p_email: parsed.data.email,
    p_role: parsed.data.role,
    p_token_hash: tokenHash,
  });
  if (error) return { ok: false, error: dbErrorMessage(error) };

  revalidatePath("/members");
  // The raw token is returned once so the inviter can share it; only its hash is stored.
  return {
    ok: true,
    message: `Invitation created for ${parsed.data.email}.`,
    data: { link: `${publicEnv.NEXT_PUBLIC_SITE_URL}/invite?token=${token}` },
  };
}

export async function revokeInvitation(invitationId: string): Promise<ActionResult> {
  await requireStaff();
  const id = uuidSchema.safeParse(invitationId);
  if (!id.success) return { ok: false, error: "Invalid invitation." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("revoke_invitation", { p_invitation: id.data });
  if (error) return { ok: false, error: dbErrorMessage(error) };
  revalidatePath("/members");
  return { ok: true, message: "Invitation revoked." };
}

export async function changeMemberRole(userId: string, role: string): Promise<ActionResult> {
  const ctx = await requireStaff();
  const parsed = z.object({ userId: uuidSchema, role: roleSchema }).safeParse({ userId, role });
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("change_member_role", {
    p_org: ctx.org.id,
    p_user: parsed.data.userId,
    p_role: parsed.data.role,
  });
  if (error) return { ok: false, error: dbErrorMessage(error) };
  revalidateMember(parsed.data.userId);
  return { ok: true, message: "Role updated." };
}

export async function setMemberStatus(userId: string, status: string): Promise<ActionResult> {
  const ctx = await requireStaff();
  const parsed = z.object({ userId: uuidSchema, status: z.enum(["active", "suspended"]) }).safeParse({ userId, status });
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_member_status", {
    p_org: ctx.org.id,
    p_user: parsed.data.userId,
    p_status: parsed.data.status,
  });
  if (error) return { ok: false, error: dbErrorMessage(error) };
  revalidateMember(parsed.data.userId);
  return { ok: true, message: parsed.data.status === "suspended" ? "Member suspended." : "Member reactivated." };
}

export async function removeMember(userId: string): Promise<ActionResult> {
  const ctx = await requireStaff();
  const id = uuidSchema.safeParse(userId);
  if (!id.success) return { ok: false, error: "Invalid member." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("remove_member", { p_org: ctx.org.id, p_user: id.data });
  if (error) return { ok: false, error: dbErrorMessage(error) };
  revalidateMember();
  return { ok: true, message: "Member removed." };
}

export async function updateMemberNotes(userId: string, notes: string): Promise<ActionResult> {
  const ctx = await requireStaff();
  const id = uuidSchema.safeParse(userId);
  const parsed = memberNotesSchema.safeParse({ notes });
  if (!id.success || !parsed.success) return { ok: false, error: "Notes must be at most 2000 characters." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_member_notes", { p_org: ctx.org.id, p_user: id.data, p_notes: parsed.data.notes });
  if (error) return { ok: false, error: dbErrorMessage(error) };
  revalidateMember(id.data);
  return { ok: true, message: "Notes saved." };
}

export async function assignMembership(userId: string, planId: string, endDate: string | null): Promise<ActionResult> {
  const ctx = await requireStaff();
  const parsed = z
    .object({
      userId: uuidSchema,
      planId: uuidSchema,
      endDate: z.iso.date().nullable(),
    })
    .safeParse({ userId, planId, endDate: endDate || null });
  if (!parsed.success) return { ok: false, error: "Choose a plan and a valid end date." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("assign_membership", {
    p_org: ctx.org.id,
    p_user: parsed.data.userId,
    p_plan: parsed.data.planId,
    p_end_at: parsed.data.endDate ? `${parsed.data.endDate}T23:59:59Z` : null,
  });
  if (error) return { ok: false, error: dbErrorMessage(error) };
  revalidateMember(parsed.data.userId);
  return { ok: true, message: "Membership assigned." };
}

export async function setMembershipStatus(membershipId: string, status: string, userId: string): Promise<ActionResult> {
  await requireStaff();
  const parsed = z
    .object({ membershipId: uuidSchema, status: z.enum(["active", "inactive"]), userId: uuidSchema })
    .safeParse({ membershipId, status, userId });
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_membership_status", {
    p_membership: parsed.data.membershipId,
    p_status: parsed.data.status,
  });
  if (error) return { ok: false, error: dbErrorMessage(error) };
  revalidateMember(parsed.data.userId);
  return { ok: true, message: parsed.data.status === "active" ? "Membership activated." : "Membership deactivated." };
}

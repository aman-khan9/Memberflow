"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/auth";
import { dbErrorMessage, type ActionResult } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import { announcementSchema, fieldErrors, uuidSchema } from "@/lib/validation";

export type AnnouncementInput = { title: string; body: string; publish: boolean };

function revalidateAnnouncements() {
  revalidatePath("/announcements");
  revalidatePath("/portal");
  revalidatePath("/portal/announcements");
}

export async function saveAnnouncement(id: string | null, input: AnnouncementInput): Promise<ActionResult> {
  const ctx = await requireStaff();
  const parsed = announcementSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Check the highlighted fields.", fieldErrors: fieldErrors(parsed.error) };
  const supabase = await createClient();

  if (id) {
    const valid = uuidSchema.safeParse(id);
    if (!valid.success) return { ok: false, error: "Invalid announcement." };
    const { data: current } = await supabase.from("announcements").select("published_at").eq("id", valid.data).eq("organization_id", ctx.org.id).maybeSingle();
    if (!current) return { ok: false, error: "Announcement not found." };
    // Keep the original publish time when re-saving a published announcement.
    const published_at = parsed.data.publish ? (current.published_at ?? new Date().toISOString()) : null;
    const { error } = await supabase
      .from("announcements")
      .update({ title: parsed.data.title, body: parsed.data.body, published_at })
      .eq("id", valid.data)
      .eq("organization_id", ctx.org.id);
    if (error) return { ok: false, error: dbErrorMessage(error) };
  } else {
    const { error } = await supabase.from("announcements").insert({
      organization_id: ctx.org.id,
      title: parsed.data.title,
      body: parsed.data.body,
      published_at: parsed.data.publish ? new Date().toISOString() : null,
      author_id: ctx.user.id,
    });
    if (error) return { ok: false, error: dbErrorMessage(error) };
  }
  revalidateAnnouncements();
  return { ok: true, message: parsed.data.publish ? "Announcement published." : "Draft saved." };
}

export async function setAnnouncementPublished(id: string, publish: boolean): Promise<ActionResult> {
  const ctx = await requireStaff();
  const valid = uuidSchema.safeParse(id);
  if (!valid.success) return { ok: false, error: "Invalid announcement." };
  const supabase = await createClient();
  const { error, count } = await supabase
    .from("announcements")
    .update({ published_at: publish ? new Date().toISOString() : null }, { count: "exact" })
    .eq("id", valid.data)
    .eq("organization_id", ctx.org.id);
  if (error) return { ok: false, error: dbErrorMessage(error) };
  if (count === 0) return { ok: false, error: "Announcement not found." };
  revalidateAnnouncements();
  return { ok: true, message: publish ? "Published." : "Moved back to drafts." };
}

export async function deleteAnnouncement(id: string): Promise<ActionResult> {
  const ctx = await requireStaff();
  const valid = uuidSchema.safeParse(id);
  if (!valid.success) return { ok: false, error: "Invalid announcement." };
  const supabase = await createClient();
  const { error, count } = await supabase
    .from("announcements")
    .delete({ count: "exact" })
    .eq("id", valid.data)
    .eq("organization_id", ctx.org.id);
  if (error) return { ok: false, error: dbErrorMessage(error) };
  if (count === 0) return { ok: false, error: "Announcement not found." };
  revalidateAnnouncements();
  return { ok: true, message: "Announcement deleted." };
}

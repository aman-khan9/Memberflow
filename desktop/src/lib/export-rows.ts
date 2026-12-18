import type { Views } from "@/lib/supabase/database.types";

/** Shape expected by the Rust `export_members_csv` command (camelCase, validated in Rust). */
export type ExportRow = {
  name: string;
  email: string;
  role: "owner" | "admin" | "member";
  plan: string;
  membershipStatus: "active" | "pending" | "inactive" | "expired" | "none";
  joined: string;
};

export function toExportRows(rows: readonly Views<"member_directory">[]): ExportRow[] {
  return rows.map((r) => ({
    name: r.display_name ?? "",
    email: r.email,
    role: r.role,
    plan: r.plan_name ?? "",
    membershipStatus: r.membership_status ?? "none",
    joined: r.joined_at.slice(0, 10),
  }));
}

export function exportFileName(orgSlug: string, now = new Date()) {
  const slug = orgSlug.replace(/[^a-z0-9-]/g, "").slice(0, 60) || "members";
  return `${slug}-members-${now.toISOString().slice(0, 10)}.csv`;
}

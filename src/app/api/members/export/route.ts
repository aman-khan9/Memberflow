import { NextResponse } from "next/server";
import { getOrgContext } from "@/lib/auth";
import { toCsv, type CsvColumn } from "@/lib/csv";
import { formatMoney } from "@/lib/format";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { createClient } from "@/lib/supabase/server";
import type { Views } from "@/lib/supabase/database.types";

type Row = Views<"member_directory">;

const COLUMNS: CsvColumn<Row>[] = [
  { header: "Name", value: (r) => r.display_name },
  { header: "Email", value: (r) => r.email },
  { header: "Role", value: (r) => r.role },
  { header: "Account status", value: (r) => r.member_status },
  { header: "Joined", value: (r) => r.joined_at.slice(0, 10) },
  { header: "Plan", value: (r) => r.plan_name },
  {
    header: "Price",
    value: (r) => (r.plan_amount_minor !== null && r.plan_currency ? formatMoney(r.plan_amount_minor, r.plan_currency) : null),
  },
  { header: "Interval", value: (r) => r.plan_interval },
  { header: "Membership status", value: (r) => r.membership_status ?? "none" },
  { header: "Membership ends", value: (r) => r.membership_end_at?.slice(0, 10) },
  { header: "Subscription status", value: (r) => r.subscription_status },
];

const MAX_EXPORT_ROWS = 10_000;

/** Staff-only CSV export of the current organization's member directory. */
export async function GET() {
  const ctx = await getOrgContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!ctx.isStaff) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const supabase = await createClient();
  const { rows: data, truncated, error } = await fetchAll(
    (from, to) =>
      supabase
        .from("member_directory")
        .select("*")
        .eq("organization_id", ctx.org.id)
        .order("joined_at", { ascending: true })
        .order("user_id")
        .range(from, to),
    { max: MAX_EXPORT_ROWS },
  );
  if (error) return NextResponse.json({ error: "Export failed" }, { status: 500 });
  // Never hand out a silently partial file.
  if (truncated) {
    return NextResponse.json({ error: `Exports are limited to ${MAX_EXPORT_ROWS} members.` }, { status: 413 });
  }

  const filename = `${ctx.org.slug}-members-${new Date().toISOString().slice(0, 10)}.csv`;
  // Prepend a BOM so spreadsheet apps detect UTF-8.
  return new NextResponse("﻿" + toCsv(data, COLUMNS), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}

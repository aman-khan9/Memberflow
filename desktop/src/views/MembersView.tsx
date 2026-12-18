import { useEffect, useMemo, useState } from "react";
import { formatDate } from "@/lib/format";
import type { Views } from "@/lib/supabase/database.types";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { exportFileName, toExportRows } from "../lib/export-rows";
import { exportMembersCsv, isNative, notify } from "../lib/native";
import type { Client } from "../lib/supabase";
import { Button, Muted } from "../ui";
import type { Org } from "./Shell";

type Row = Views<"member_directory">;

export function MembersView({ client, org, pageSize }: { client: Client; org: Org; pageSize: number }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [truncated, setTruncated] = useState(false);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    // Page past PostgREST's max_rows cap; flag (never hide) truncation.
    fetchAll(
      (from, to) =>
        client.from("member_directory").select("*").eq("organization_id", org.id).order("joined_at", { ascending: false }).order("user_id").range(from, to),
      { max: 10_000 },
    ).then(({ rows, truncated, error }) => {
      if (error) return setStatus("Couldn't load members.");
      setRows(rows);
      setTruncated(truncated);
    });
  }, [client, org.id]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (rows ?? []).filter((r) => !q || [r.display_name, r.email, r.plan_name].some((v) => v?.toLowerCase().includes(q)));
  }, [rows, query]);
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const visible = filtered.slice(page * pageSize, page * pageSize + pageSize);

  async function onExport() {
    setStatus(null);
    try {
      const path = await exportMembersCsv(toExportRows(filtered), exportFileName(org.slug));
      if (path) {
        setStatus(`Saved ${filtered.length} rows to ${path}`);
        await notify("Export complete", `${filtered.length} members exported.`);
      }
    } catch (e) {
      setStatus(typeof e === "string" ? e : e instanceof Error ? e.message : "Export failed.");
    }
  }

  if (!rows) return <Muted>{status ?? "Loading…"}</Muted>;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Member directory</h1>
        <div className="flex gap-2">
          <input
            aria-label="Search members"
            placeholder="Search name, email or plan"
            className="w-64 rounded-lg border border-[var(--line)] bg-transparent px-3 py-2 text-sm"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(0);
            }}
          />
          <Button onClick={onExport} disabled={!isNative()} title={isNative() ? undefined : "Available in the desktop app"}>
            Export CSV
          </Button>
        </div>
      </div>
      {truncated && <p role="status" className="text-sm text-amber-600">Showing the 10,000 most recent members; export and search cover these rows only.</p>}
      {status && <p role="status" className="text-sm text-[var(--muted)]">{status}</p>}
      <div className="overflow-auto rounded-xl border border-[var(--line)]">
        <table className="w-full text-left text-sm">
          <thead className="bg-[var(--soft)] text-xs text-[var(--muted)]">
            <tr>
              <th className="px-3 py-2">Member</th>
              <th className="px-3 py-2">Role</th>
              <th className="px-3 py-2">Plan</th>
              <th className="px-3 py-2">Membership</th>
              <th className="px-3 py-2">Joined</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((r) => (
              <tr key={r.user_id} className="border-t border-[var(--line)]">
                <td className="px-3 py-2">
                  <div className="font-medium">{r.display_name ?? "—"}</div>
                  <div className="text-xs text-[var(--muted)]">{r.email}</div>
                </td>
                <td className="px-3 py-2 capitalize">{r.role}</td>
                <td className="px-3 py-2">{r.plan_name ?? "—"}</td>
                <td className="px-3 py-2 capitalize">{r.membership_status ?? "none"}</td>
                <td className="px-3 py-2">{formatDate(r.joined_at)}</td>
              </tr>
            ))}
            {!visible.length && (
              <tr>
                <td colSpan={5} className="px-3 py-8 text-center text-[var(--muted)]">No members match.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between text-sm text-[var(--muted)]">
        <span>{filtered.length} members · page {page + 1} of {pages}</span>
        <div className="flex gap-2">
          <Button variant="ghost" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Previous</Button>
          <Button variant="ghost" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>Next</Button>
        </div>
      </div>
    </>
  );
}

import { useEffect, useState } from "react";
import { formatDateTime } from "@/lib/format";
import type { Client } from "../lib/supabase";
import { Card, Muted } from "../ui";
import type { Org } from "./Shell";

export function ActivityView({ client, org }: { client: Client; org: Org }) {
  const [rows, setRows] = useState<{ id: number; action: string; created_at: string }[] | null>(null);
  useEffect(() => {
    client
      .from("audit_logs")
      .select("id, action, created_at")
      .eq("organization_id", org.id)
      .order("created_at", { ascending: false })
      .limit(25)
      .then(({ data }) => setRows(data ?? []));
  }, [client, org.id]);

  if (!rows) return <Muted>Loading…</Muted>;
  return (
    <>
      <h1 className="text-xl font-semibold">Recent activity</h1>
      <Card>
        {rows.length ? (
          <ul className="flex flex-col divide-y divide-[var(--line)] text-sm">
            {rows.map((r) => (
              <li key={r.id} className="flex justify-between gap-4 py-2">
                <code className="text-xs">{r.action}</code>
                <span className="text-[var(--muted)]">{formatDateTime(r.created_at)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <Muted>No activity yet.</Muted>
        )}
      </Card>
    </>
  );
}

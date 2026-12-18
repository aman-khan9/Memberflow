import Link from "next/link";
import { ScrollText } from "lucide-react";
import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireStaff } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Audit log" };
const PAGE_SIZE = 50;

function summarize(metadata: unknown) {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return "";
  return Object.entries(metadata as Record<string, unknown>)
    .filter(([, v]) => v !== null && v !== undefined && typeof v !== "object")
    .map(([k, v]) => `${k.replace(/_/g, " ")}: ${String(v)}`)
    .join(" · ");
}

export default async function AuditPage({ searchParams }: PageProps<"/audit">) {
  const ctx = await requireStaff();
  const pageParam = Number((await searchParams).page ?? 1);
  const page = Number.isInteger(pageParam) && pageParam > 0 && pageParam < 10_000 ? pageParam : 1;
  const supabase = await createClient();
  const { data, count, error } = await supabase
    .from("audit_logs")
    .select("id, actor_id, action, entity_type, entity_id, metadata, created_at", { count: "exact" })
    .eq("organization_id", ctx.org.id)
    .order("created_at", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (error) throw new Error("Failed to load audit log");

  const actorIds = [...new Set(data.map((d) => d.actor_id).filter((v): v is string => !!v))];
  const { data: actors } = actorIds.length ? await supabase.from("profiles").select("id, display_name, email").in("id", actorIds) : { data: [] };
  const actorName = new Map((actors ?? []).map((a) => [a.id, a.display_name ?? a.email]));
  const totalPages = Math.max(1, Math.ceil((count ?? 0) / PAGE_SIZE));

  return (
    <>
      <PageHeader title="Audit log" description="An append-only record of significant changes in this organization." />
      {!data.length ? (
        <EmptyState icon={ScrollText} title="No activity yet" description="Changes to members, plans, billing and announcements will appear here." />
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>When</TableHead>
                  <TableHead>Who</TableHead>
                  <TableHead>Action</TableHead>
                  <TableHead>Details</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="whitespace-nowrap">{formatDateTime(row.created_at)}</TableCell>
                    <TableCell>{row.actor_id ? (actorName.get(row.actor_id) ?? "Former member") : "System (Stripe sync)"}</TableCell>
                    <TableCell><code className="text-xs">{row.action}</code></TableCell>
                    <TableCell className="max-w-md truncate text-muted-foreground">{summarize(row.metadata)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <div className="flex items-center justify-between text-sm text-muted-foreground">
            <span>Page {page} of {totalPages}</span>
            <div className="flex gap-2">
              {page > 1 && <Button variant="outline" size="sm" nativeButton={false} render={<Link href={`/audit?page=${page - 1}`} />}>Newer</Button>}
              {page < totalPages && <Button variant="outline" size="sm" nativeButton={false} render={<Link href={`/audit?page=${page + 1}`} />}>Older</Button>}
            </div>
          </div>
        </>
      )}
    </>
  );
}

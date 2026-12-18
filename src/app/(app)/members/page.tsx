import { Download } from "lucide-react";
import { Notice } from "@/components/app/notice";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { requireStaff } from "@/lib/auth";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { createClient } from "@/lib/supabase/server";
import { InviteDialog } from "./invite-dialog";
import { InvitationsList } from "./invitations-list";
import { MembersTable } from "./members-table";

export const metadata = { title: "Members" };

/** Client-side table: fine for demo-scale tenants; see docs/ARCHITECTURE.md for the server-paging trade-off. */
const MAX_ROWS = 2000;

async function loadMembersPage(orgId: string) {
  const supabase = await createClient();
  const [{ rows: members, truncated, error }, { data: invitations }] = await Promise.all([
    fetchAll(
      (from, to) =>
        supabase
          .from("member_directory")
          .select("*")
          .eq("organization_id", orgId)
          .order("joined_at", { ascending: false })
          .order("user_id")
          .range(from, to),
      { max: MAX_ROWS },
    ),
    supabase
      .from("invitations")
      .select("id, email, role, expires_at, created_at")
      .eq("organization_id", orgId)
      .is("accepted_at", null)
      .is("revoked_at", null)
      .order("created_at", { ascending: false }),
  ]);
  if (error) throw new Error("Failed to load members");
  const now = Date.now();
  return {
    members,
    truncated,
    invitations: (invitations ?? []).map((i) => ({ ...i, expired: new Date(i.expires_at).getTime() <= now })),
  };
}

export default async function MembersPage() {
  const ctx = await requireStaff();
  const { members, truncated, invitations } = await loadMembersPage(ctx.org.id);

  return (
    <>
      <PageHeader
        title="Members"
        description={`${members.length}${truncated ? "+" : ""} people in ${ctx.org.name}`}
        actions={
          <>
            <Button variant="outline" nativeButton={false} render={<a href="/api/members/export" download />}>
              <Download aria-hidden /> Export CSV
            </Button>
            <InviteDialog canInviteStaff={ctx.isOwner} />
          </>
        }
      />
      {truncated && (
        <Notice tone="warning">
          Showing the {MAX_ROWS.toLocaleString("en-US")} most recently joined members. Search and filters apply to these rows only. Use Export CSV for the full list.
        </Notice>
      )}
      <InvitationsList invitations={invitations} canRevokeStaff={ctx.isOwner} />
      <MembersTable rows={members} />
    </>
  );
}

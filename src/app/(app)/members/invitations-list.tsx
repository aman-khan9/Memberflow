"use client";

import { Mail } from "lucide-react";
import { useTransition } from "react";
import { toast } from "sonner";
import { revokeInvitation } from "@/server/members";
import { RoleBadge } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDate } from "@/lib/format";
import type { OrgRole } from "@/lib/supabase/database.types";

export type InvitationItem = { id: string; email: string; role: OrgRole; expires_at: string; expired: boolean };

export function InvitationsList({ invitations, canRevokeStaff }: { invitations: InvitationItem[]; canRevokeStaff: boolean }) {
  const [pending, startTransition] = useTransition();
  if (!invitations.length) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Pending invitations</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col divide-y">
        {invitations.map((inv) => {
          const { expired } = inv;
          return (
            <div key={inv.id} className="flex flex-wrap items-center gap-3 py-2 text-sm first:pt-0 last:pb-0">
              <Mail className="size-4 text-muted-foreground" aria-hidden />
              <span className="font-medium">{inv.email}</span>
              <RoleBadge role={inv.role} />
              <span className={expired ? "text-destructive" : "text-muted-foreground"}>
                {expired ? "Expired" : `Expires ${formatDate(inv.expires_at)}`}
              </span>
              {(canRevokeStaff || inv.role === "member") && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="ml-auto"
                  disabled={pending}
                  onClick={() =>
                    startTransition(async () => {
                      const res = await revokeInvitation(inv.id);
                      if (res.ok) toast.success(res.message);
                      else toast.error(res.error);
                    })
                  }
                >
                  Revoke
                </Button>
              )}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

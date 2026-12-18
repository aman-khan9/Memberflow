"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { changeMemberRole, removeMember, setMemberStatus } from "@/server/members";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { OrgMemberStatus, OrgRole } from "@/lib/supabase/database.types";

type Props = {
  userId: string;
  name: string;
  role: OrgRole;
  status: OrgMemberStatus;
  canChangeRole: boolean;
  canManage: boolean;
  isSelf: boolean;
};

export function MemberAdminActions({ userId, name, role, status, canChangeRole, canManage, isSelf }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const run = (fn: () => Promise<{ ok: boolean; message?: string; error?: string }>, after?: () => void) =>
    startTransition(async () => {
      const res = await fn();
      if (res.ok) {
        toast.success(res.message ?? "Saved.");
        after?.();
      } else toast.error(res.error ?? "Something went wrong.");
    });

  if (!canManage) return <p className="text-sm text-muted-foreground">No actions available.</p>;

  return (
    <div className="flex flex-col gap-4">
      {canChangeRole && !isSelf && (
        <Field>
          <FieldLabel htmlFor="member-role">Role</FieldLabel>
          <NativeSelect id="member-role" value={role} disabled={pending} onChange={(e) => run(() => changeMemberRole(userId, e.target.value))}>
            <NativeSelectOption value="member">Member</NativeSelectOption>
            <NativeSelectOption value="admin">Administrator</NativeSelectOption>
            <NativeSelectOption value="owner">Owner</NativeSelectOption>
          </NativeSelect>
        </Field>
      )}
      <div className="flex flex-wrap gap-2">
        {status === "active" ? (
          <ConfirmButton
            label="Suspend"
            title={`Suspend ${name}?`}
            description="They will lose access to this organization until reactivated. Their records are kept."
            disabled={pending}
            onConfirm={() => run(() => setMemberStatus(userId, "suspended"))}
          />
        ) : (
          <Button variant="outline" disabled={pending} onClick={() => run(() => setMemberStatus(userId, "active"))}>
            Reactivate
          </Button>
        )}
        <ConfirmButton
          label="Remove"
          destructive
          title={`Remove ${name} from the organization?`}
          description="Their current manual membership ends now. Payment history is kept. Members with an active paid subscription must cancel it first."
          disabled={pending}
          onConfirm={() => run(() => removeMember(userId), () => router.push("/members"))}
        />
      </div>
    </div>
  );
}

function ConfirmButton({
  label,
  title,
  description,
  onConfirm,
  disabled,
  destructive,
}: {
  label: string;
  title: string;
  description: string;
  onConfirm: () => void;
  disabled?: boolean;
  destructive?: boolean;
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger render={<Button variant={destructive ? "destructive" : "outline"} disabled={disabled} />}>{label}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction variant={destructive ? "destructive" : "default"} onClick={onConfirm}>
            {label}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

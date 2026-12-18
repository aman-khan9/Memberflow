"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { assignMembership, setMembershipStatus } from "@/server/members";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { MembershipStatus, RecordSource } from "@/lib/supabase/database.types";

type Props = {
  userId: string;
  plans: { id: string; name: string }[];
  latest: { id: string; status: MembershipStatus; source: RecordSource } | null;
  disabled: boolean;
};

export function MembershipControls({ userId, plans, latest, disabled }: Props) {
  const [planId, setPlanId] = useState(plans[0]?.id ?? "");
  const [endDate, setEndDate] = useState("");
  const [pending, startTransition] = useTransition();

  const run = (fn: () => Promise<{ ok: boolean; message?: string; error?: string }>) =>
    startTransition(async () => {
      const res = await fn();
      if (res.ok) toast.success(res.message ?? "Saved.");
      else toast.error(res.error ?? "Something went wrong.");
    });

  if (disabled) return null;
  if (!plans.length) {
    return <p className="text-sm text-muted-foreground">Create an active plan first to assign memberships.</p>;
  }

  const manual = latest && latest.source !== "stripe";

  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
        <Field>
          <FieldLabel htmlFor="assign-plan">Plan</FieldLabel>
          <NativeSelect id="assign-plan" value={planId} onChange={(e) => setPlanId(e.target.value)}>
            {plans.map((p) => (
              <NativeSelectOption key={p.id} value={p.id}>
                {p.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
        <Field>
          <FieldLabel htmlFor="assign-end">End date (optional)</FieldLabel>
          <Input id="assign-end" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
        </Field>
        <Button disabled={pending || !planId} onClick={() => run(() => assignMembership(userId, planId, endDate || null))}>
          Assign plan
        </Button>
      </div>
      {manual && latest.status === "active" && (
        <Button variant="outline" className="self-start" disabled={pending} onClick={() => run(() => setMembershipStatus(latest.id, "inactive", userId))}>
          Deactivate current membership
        </Button>
      )}
      {manual && latest.status === "inactive" && (
        <Button variant="outline" className="self-start" disabled={pending} onClick={() => run(() => setMembershipStatus(latest.id, "active", userId))}>
          Reactivate last membership
        </Button>
      )}
    </div>
  );
}

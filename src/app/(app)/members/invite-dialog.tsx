"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Check, Copy, UserPlus } from "lucide-react";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "zod";
import { inviteMember } from "@/server/members";
import { FormStatus } from "@/components/forms/form-status";
import { SubmitButton } from "@/components/forms/submit-button";
import { TextField } from "@/components/forms/text-field";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { ActionResult } from "@/lib/errors";
import { inviteSchema } from "@/lib/validation";

type Values = z.input<typeof inviteSchema>;

export function InviteDialog({ canInviteStaff }: { canInviteStaff: boolean }) {
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [result, setResult] = useState<ActionResult<{ link: string }> | null>(null);
  const [pending, startTransition] = useTransition();
  const form = useForm<Values>({ resolver: zodResolver(inviteSchema), defaultValues: { email: "", role: "member" } });

  function reset() {
    form.reset();
    setLink(null);
    setResult(null);
    setCopied(false);
  }

  const onSubmit = form.handleSubmit((values) =>
    startTransition(async () => {
      const res = await inviteMember(values);
      setResult(res);
      if (res.ok && res.data) setLink(res.data.link);
      if (!res.ok && res.fieldErrors?.email) form.setError("email", { message: res.fieldErrors.email[0] });
    }),
  );

  async function copy() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      toast.error("Couldn't copy automatically. Select the link and copy it manually.");
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) reset();
      }}
    >
      <DialogTrigger render={<Button />}>
        <UserPlus aria-hidden /> Invite
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Invite someone</DialogTitle>
          <DialogDescription>
            Creates a single-use link valid for 7 days. It only works for an account with this verified email address.
          </DialogDescription>
        </DialogHeader>
        {link ? (
          <div className="flex flex-col gap-3">
            <FormStatus state={result} />
            <Field>
              <FieldLabel htmlFor="invite-link">Invitation link</FieldLabel>
              <div className="flex gap-2">
                <Input id="invite-link" readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
                <Button type="button" variant="outline" size="icon" onClick={copy} aria-label="Copy link">
                  {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
                </Button>
              </div>
            </Field>
            <p className="text-xs text-muted-foreground">
              Email delivery isn&apos;t configured in this demo. Share the link with the invitee yourself. It is shown only once.
            </p>
            <DialogFooter>
              <Button variant="outline" onClick={reset}>Invite another</Button>
              <Button onClick={() => setOpen(false)}>Done</Button>
            </DialogFooter>
          </div>
        ) : (
          <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
            {result && !result.ok && <FormStatus state={result} />}
            <TextField label="Email" type="email" autoComplete="off" error={form.formState.errors.email?.message} {...form.register("email")} />
            <Field>
              <FieldLabel htmlFor="role">Role</FieldLabel>
              <NativeSelect id="role" {...form.register("role")}>
                <NativeSelectOption value="member">Member</NativeSelectOption>
                {canInviteStaff && <NativeSelectOption value="admin">Administrator</NativeSelectOption>}
                {canInviteStaff && <NativeSelectOption value="owner">Owner</NativeSelectOption>}
              </NativeSelect>
            </Field>
            <DialogFooter>
              <SubmitButton pending={pending}>Create invitation</SubmitButton>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

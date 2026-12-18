"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Pencil, Plus } from "lucide-react";
import { useState, useTransition } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "zod";
import { deleteAnnouncement, saveAnnouncement, setAnnouncementPublished } from "@/server/announcements";
import { FormStatus } from "@/components/forms/form-status";
import { SubmitButton } from "@/components/forms/submit-button";
import { TextField } from "@/components/forms/text-field";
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
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { ActionResult } from "@/lib/errors";
import { announcementSchema } from "@/lib/validation";

type Values = z.input<typeof announcementSchema>;

export function AnnouncementDialog({ announcement }: { announcement?: Values & { id: string } }) {
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, startTransition] = useTransition();
  const form = useForm<Values>({
    resolver: zodResolver(announcementSchema),
    defaultValues: announcement ?? { title: "", body: "", publish: false },
  });
  const errors = form.formState.errors;

  const onSubmit = form.handleSubmit((values) =>
    startTransition(async () => {
      const res = await saveAnnouncement(announcement?.id ?? null, values);
      setResult(res);
      if (res.ok) {
        toast.success(res.message);
        setOpen(false);
        if (!announcement) form.reset();
      }
    }),
  );

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) setResult(null); }}>
      <DialogTrigger render={announcement ? <Button variant="outline" size="sm" /> : <Button />}>
        {announcement ? <Pencil aria-hidden /> : <Plus aria-hidden />} {announcement ? "Edit" : "New announcement"}
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{announcement ? "Edit announcement" : "New announcement"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
          {result && !result.ok && <FormStatus state={result} />}
          <TextField label="Title" error={errors.title?.message} {...form.register("title")} />
          <Field data-invalid={!!errors.body || undefined}>
            <FieldLabel htmlFor="announcement-body">Message</FieldLabel>
            <Textarea id="announcement-body" rows={8} maxLength={10000} aria-invalid={!!errors.body || undefined} {...form.register("body")} />
            {errors.body && <FieldError>{errors.body.message}</FieldError>}
          </Field>
          <Controller
            control={form.control}
            name="publish"
            render={({ field }) => (
              <Field orientation="horizontal">
                <Switch id="announcement-publish" checked={field.value} onCheckedChange={field.onChange} />
                <FieldLabel htmlFor="announcement-publish">Publish to members</FieldLabel>
              </Field>
            )}
          />
          <DialogFooter>
            <SubmitButton pending={pending}>Save</SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function AnnouncementActions({ id, title, published }: { id: string; title: string; published: boolean }) {
  const [pending, startTransition] = useTransition();
  const run = (fn: () => Promise<ActionResult>) =>
    startTransition(async () => {
      const res = await fn();
      if (res.ok) toast.success(res.message);
      else toast.error(res.error);
    });
  return (
    <>
      <Button variant="ghost" size="sm" disabled={pending} onClick={() => run(() => setAnnouncementPublished(id, !published))}>
        {published ? "Unpublish" : "Publish"}
      </Button>
      <AlertDialog>
        <AlertDialogTrigger render={<Button variant="ghost" size="sm" className="text-destructive" disabled={pending} />}>Delete</AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{title}”?</AlertDialogTitle>
            <AlertDialogDescription>This can&apos;t be undone. The deletion is recorded in the audit log.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => run(() => deleteAnnouncement(id))}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

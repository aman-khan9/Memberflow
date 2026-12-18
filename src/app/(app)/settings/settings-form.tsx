"use client";

import { useActionState } from "react";
import { updateOrganizationSettings } from "@/server/org";
import { FormStatus, fieldError } from "@/components/forms/form-status";
import { SubmitButton } from "@/components/forms/submit-button";
import { TextField } from "@/components/forms/text-field";
import { Field, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { initialActionState } from "@/lib/errors";

export function SettingsForm({ name, contactEmail, description }: { name: string; contactEmail: string; description: string }) {
  const [state, action] = useActionState(updateOrganizationSettings, initialActionState);
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <FormStatus state={state} />
      <TextField label="Organization name" name="name" defaultValue={name} error={fieldError(state, "name")} />
      <TextField label="Contact email" name="contactEmail" type="email" defaultValue={contactEmail} error={fieldError(state, "contactEmail")} description="Shown to members for questions." />
      <Field>
        <FieldLabel htmlFor="description">Description</FieldLabel>
        <Textarea id="description" name="description" defaultValue={description} maxLength={500} rows={3} />
      </Field>
      <SubmitButton className="self-start">Save settings</SubmitButton>
    </form>
  );
}

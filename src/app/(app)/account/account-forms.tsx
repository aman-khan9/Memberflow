"use client";

import { useActionState } from "react";
import { updatePassword } from "@/app/(auth)/actions";
import { updateProfile } from "@/server/profile";
import { FormStatus, fieldError } from "@/components/forms/form-status";
import { SubmitButton } from "@/components/forms/submit-button";
import { TextField } from "@/components/forms/text-field";
import { initialActionState } from "@/lib/errors";

export function ProfileForm({ displayName }: { displayName: string }) {
  const [state, action] = useActionState(updateProfile, initialActionState);
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <FormStatus state={state} />
      <TextField label="Display name" name="displayName" defaultValue={displayName} autoComplete="name" error={fieldError(state, "displayName")} />
      <SubmitButton className="self-start">Save profile</SubmitButton>
    </form>
  );
}

export function PasswordForm() {
  const [state, action] = useActionState(updatePassword, initialActionState);
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <FormStatus state={state} />
      <TextField label="New password" name="password" type="password" autoComplete="new-password" error={fieldError(state, "password")} />
      <TextField label="Confirm password" name="confirm" type="password" autoComplete="new-password" error={fieldError(state, "confirm")} />
      <SubmitButton className="self-start">Change password</SubmitButton>
    </form>
  );
}

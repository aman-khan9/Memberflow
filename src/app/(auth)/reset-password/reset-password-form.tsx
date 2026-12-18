"use client";

import Link from "next/link";
import { useActionState } from "react";
import { updatePassword } from "../actions";
import { FormStatus, fieldError } from "@/components/forms/form-status";
import { SubmitButton } from "@/components/forms/submit-button";
import { TextField } from "@/components/forms/text-field";
import { Button } from "@/components/ui/button";
import { initialActionState } from "@/lib/errors";

export function ResetPasswordForm() {
  const [state, action] = useActionState(updatePassword, initialActionState);
  if (state.ok && state.message) {
    return (
      <div className="flex flex-col gap-4">
        <FormStatus state={state} />
        <Button nativeButton={false} render={<Link href="/dashboard" />}>Continue</Button>
      </div>
    );
  }
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <FormStatus state={state} />
      <TextField label="New password" name="password" type="password" autoComplete="new-password" required error={fieldError(state, "password")} />
      <TextField label="Confirm password" name="confirm" type="password" autoComplete="new-password" required error={fieldError(state, "confirm")} />
      <SubmitButton className="w-full">Update password</SubmitButton>
    </form>
  );
}

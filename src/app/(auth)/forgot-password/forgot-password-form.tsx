"use client";

import { useActionState } from "react";
import { requestPasswordReset } from "../actions";
import { FormStatus, fieldError } from "@/components/forms/form-status";
import { SubmitButton } from "@/components/forms/submit-button";
import { TextField } from "@/components/forms/text-field";
import { initialActionState } from "@/lib/errors";

export function ForgotPasswordForm() {
  const [state, action] = useActionState(requestPasswordReset, initialActionState);
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <FormStatus state={state} />
      <TextField label="Email" name="email" type="email" autoComplete="email" required error={fieldError(state, "email")} />
      <SubmitButton className="w-full">Send reset link</SubmitButton>
    </form>
  );
}

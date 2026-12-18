"use client";

import { useActionState } from "react";
import { signUp } from "../actions";
import { FormStatus, fieldError } from "@/components/forms/form-status";
import { SubmitButton } from "@/components/forms/submit-button";
import { TextField } from "@/components/forms/text-field";
import { initialActionState } from "@/lib/errors";

export function SignupForm({ next }: { next?: string }) {
  const [state, action] = useActionState(signUp, initialActionState);
  if (state.ok && state.message) {
    return <FormStatus state={state} />;
  }
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="next" value={next ?? ""} />
      <FormStatus state={state} />
      <TextField label="Your name" name="displayName" autoComplete="name" required error={fieldError(state, "displayName")} />
      <TextField label="Email" name="email" type="email" autoComplete="email" required error={fieldError(state, "email")} />
      <TextField
        label="Password"
        name="password"
        type="password"
        autoComplete="new-password"
        required
        description="At least 10 characters, including a letter and a number."
        error={fieldError(state, "password")}
      />
      <SubmitButton className="w-full">Create account</SubmitButton>
    </form>
  );
}

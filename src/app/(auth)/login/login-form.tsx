"use client";

import Link from "next/link";
import { useActionState } from "react";
import { signIn } from "../actions";
import { FormStatus, fieldError } from "@/components/forms/form-status";
import { SubmitButton } from "@/components/forms/submit-button";
import { TextField } from "@/components/forms/text-field";
import { initialActionState } from "@/lib/errors";

export function LoginForm({ next }: { next?: string }) {
  const [state, action] = useActionState(signIn, initialActionState);
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="next" value={next ?? ""} />
      <FormStatus state={state} />
      <TextField label="Email" name="email" type="email" autoComplete="email" required error={fieldError(state, "email")} />
      <div className="flex flex-col gap-1">
        <TextField
          label="Password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          error={fieldError(state, "password")}
        />
        <Link href="/forgot-password" className="self-end text-sm text-muted-foreground underline-offset-4 hover:underline">
          Forgot password?
        </Link>
      </div>
      <SubmitButton className="w-full">Sign in</SubmitButton>
    </form>
  );
}

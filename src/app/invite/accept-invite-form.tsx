"use client";

import { useActionState } from "react";
import { acceptInvitation } from "@/server/org";
import { FormStatus } from "@/components/forms/form-status";
import { SubmitButton } from "@/components/forms/submit-button";
import { initialActionState } from "@/lib/errors";

export function AcceptInviteForm({ token }: { token: string }) {
  const [state, action] = useActionState(acceptInvitation, initialActionState);
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="token" value={token} />
      <FormStatus state={state} />
      <SubmitButton>Join organization</SubmitButton>
    </form>
  );
}

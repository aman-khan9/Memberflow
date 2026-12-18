"use client";

import { ExternalLink } from "lucide-react";
import { useTransition } from "react";
import { toast } from "sonner";
import { openCustomerPortal } from "@/server/billing";
import { SubmitButton } from "@/components/forms/submit-button";

export function ManageBillingButton() {
  const [pending, startTransition] = useTransition();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          const res = await openCustomerPortal();
          if (res && !res.ok) toast.error(res.error);
        });
      }}
    >
      <SubmitButton pending={pending} variant="outline">
        Manage billing <ExternalLink aria-hidden />
      </SubmitButton>
    </form>
  );
}

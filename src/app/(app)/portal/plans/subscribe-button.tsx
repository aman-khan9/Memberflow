"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { startCheckout } from "@/server/billing";
import { SubmitButton } from "@/components/forms/submit-button";

export function SubscribeButton({ planId }: { planId: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <form
      className="w-full"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          // On success the action redirects to Stripe Checkout.
          const res = await startCheckout(planId);
          if (res && !res.ok) toast.error(res.error);
        });
      }}
    >
      <SubmitButton pending={pending} className="w-full">
        Subscribe
      </SubmitButton>
    </form>
  );
}

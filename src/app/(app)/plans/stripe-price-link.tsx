"use client";

import { CreditCard } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { linkStripePrice, unlinkStripePrice } from "@/server/plans";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Props = { planId: string; priceId: string | null; canEdit: boolean; stripeReady: boolean };

export function StripePriceLink({ planId, priceId, canEdit, stripeReady }: Props) {
  const [value, setValue] = useState("");
  const [editing, setEditing] = useState(false);
  const [pending, startTransition] = useTransition();

  const run = (fn: () => Promise<{ ok: boolean; message?: string; error?: string }>) =>
    startTransition(async () => {
      const res = await fn();
      if (res.ok) {
        toast.success(res.message ?? "Saved.");
        setEditing(false);
        setValue("");
      } else toast.error(res.error ?? "Something went wrong.");
    });

  if (priceId) {
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/60 px-3 py-2">
        <CreditCard className="size-4 text-emerald-600" aria-hidden />
        <code className="truncate text-xs">{priceId}</code>
        {canEdit && (
          <Button variant="ghost" size="xs" className="ml-auto" disabled={pending} onClick={() => run(() => unlinkStripePrice(planId))}>
            Unlink
          </Button>
        )}
      </div>
    );
  }

  if (!canEdit) return <p className="text-xs text-muted-foreground">Not available for online payment. An owner must link a Stripe price.</p>;
  if (!stripeReady) return <p className="text-xs text-muted-foreground">Online payment unavailable: Stripe isn&apos;t configured.</p>;

  return editing ? (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => linkStripePrice(planId, value));
      }}
    >
      <Input aria-label="Stripe price ID" placeholder="price_…" value={value} onChange={(e) => setValue(e.target.value)} className="h-8" />
      <Button type="submit" size="sm" disabled={pending || !value}>
        Verify &amp; link
      </Button>
    </form>
  ) : (
    <Button variant="outline" size="sm" className="self-start" onClick={() => setEditing(true)}>
      <CreditCard aria-hidden /> Link Stripe price
    </Button>
  );
}

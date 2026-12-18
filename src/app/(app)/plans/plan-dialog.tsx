"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Pencil, Plus } from "lucide-react";
import { useState, useTransition } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "zod";
import { savePlan, setPlanActive } from "@/server/plans";
import { FormStatus } from "@/components/forms/form-status";
import { SubmitButton } from "@/components/forms/submit-button";
import { TextField } from "@/components/forms/text-field";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { ActionResult } from "@/lib/errors";
import { planSchema } from "@/lib/validation";

type Values = z.input<typeof planSchema>;
type ExistingPlan = Values & { id: string; linked: boolean; description: string };

export function PlanDialog({ plan, currency }: { plan?: ExistingPlan; currency: string }) {
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, startTransition] = useTransition();
  const form = useForm<Values, unknown, z.output<typeof planSchema>>({
    resolver: zodResolver(planSchema),
    defaultValues: plan ?? { name: "", description: "", amount: "", interval: "month", active: true },
  });
  const errors = form.formState.errors;
  const locked = plan?.linked ?? false;

  // Validate with the shared schema client-side; send raw strings so the server re-parses them.
  const onSubmit = form.handleSubmit(() => {
    const raw = form.getValues();
    startTransition(async () => {
      const res = await savePlan(plan?.id ?? null, {
        name: raw.name,
        description: raw.description ?? "",
        amount: raw.amount,
        interval: raw.interval,
        active: raw.active,
      });
      setResult(res);
      if (res.ok) {
        toast.success(res.message);
        setOpen(false);
        if (!plan) form.reset();
      }
    });
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setResult(null);
      }}
    >
      <DialogTrigger render={plan ? <Button variant="ghost" size="sm" /> : <Button />}>
        {plan ? <Pencil aria-hidden /> : <Plus aria-hidden />} {plan ? "Edit" : "New plan"}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{plan ? "Edit plan" : "New plan"}</DialogTitle>
          <DialogDescription>
            {locked
              ? "This plan is linked to a Stripe price, so its amount and interval are locked. Unlink the price to change them."
              : `Prices are in ${currency.toUpperCase()}.`}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
          {result && !result.ok && <FormStatus state={result} />}
          <TextField label="Name" error={errors.name?.message} {...form.register("name")} />
          <Field data-invalid={!!errors.description || undefined}>
            <FieldLabel htmlFor="plan-description">Description</FieldLabel>
            <Textarea id="plan-description" rows={3} maxLength={500} {...form.register("description")} />
            {errors.description && <FieldError>{errors.description.message}</FieldError>}
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <TextField
              label={`Amount (${currency.toUpperCase()})`}
              inputMode="decimal"
              placeholder="49.00"
              disabled={locked}
              error={errors.amount?.message}
              {...form.register("amount")}
            />
            <Field>
              <FieldLabel htmlFor="plan-interval">Billing interval</FieldLabel>
              <NativeSelect id="plan-interval" disabled={locked} {...form.register("interval")}>
                <NativeSelectOption value="month">Monthly</NativeSelectOption>
                <NativeSelectOption value="year">Yearly</NativeSelectOption>
              </NativeSelect>
            </Field>
          </div>
          <Controller
            control={form.control}
            name="active"
            render={({ field }) => (
              <Field orientation="horizontal">
                <Switch id="plan-active" checked={field.value} onCheckedChange={field.onChange} />
                <FieldLabel htmlFor="plan-active">Available to members</FieldLabel>
              </Field>
            )}
          />
          <DialogFooter>
            <SubmitButton pending={pending}>{plan ? "Save changes" : "Create plan"}</SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function PlanActiveToggle({ planId, active }: { planId: string; active: boolean }) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const res = await setPlanActive(planId, !active);
          if (res.ok) toast.success(res.message);
          else toast.error(res.error);
        })
      }
    >
      {active ? "Hide plan" : "Make available"}
    </Button>
  );
}

import { CircleAlert, CircleCheck } from "lucide-react";
import type { ActionResult } from "@/lib/errors";
import { cn } from "@/lib/utils";

/** Inline result banner for a form action. Announced to screen readers. */
export function FormStatus({ state, className }: { state: ActionResult<unknown> | null | undefined; className?: string }) {
  if (!state) return null;
  const message = state.ok ? state.message : state.error;
  if (!message) return null;
  return (
    <div
      role={state.ok ? "status" : "alert"}
      className={cn(
        "flex items-start gap-2 rounded-lg border px-3 py-2 text-sm",
        state.ok
          ? "border-emerald-600/30 bg-emerald-600/10 text-emerald-800 dark:text-emerald-300"
          : "border-destructive/30 bg-destructive/10 text-destructive",
        className,
      )}
    >
      {state.ok ? <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden /> : <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />}
      <span>{message}</span>
    </div>
  );
}

export function fieldError(state: ActionResult<unknown> | null | undefined, field: string) {
  return state && !state.ok ? state.fieldErrors?.[field]?.[0] : undefined;
}

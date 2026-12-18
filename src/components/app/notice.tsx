import { Info, TriangleAlert, CircleCheck } from "lucide-react";
import { cn } from "@/lib/utils";

const STYLES = {
  info: "border-sky-500/30 bg-sky-500/10 text-sky-900 dark:text-sky-200",
  warning: "border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200",
  success: "border-emerald-600/30 bg-emerald-600/10 text-emerald-900 dark:text-emerald-200",
};
const ICONS = { info: Info, warning: TriangleAlert, success: CircleCheck };

export function Notice({ tone = "info", children }: { tone?: keyof typeof STYLES; children: React.ReactNode }) {
  const Icon = ICONS[tone];
  return (
    <div role="status" className={cn("flex items-start gap-2 rounded-lg border px-4 py-3 text-sm", STYLES[tone])}>
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div>{children}</div>
    </div>
  );
}

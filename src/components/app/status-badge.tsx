import { Badge } from "@/components/ui/badge";
import type { MembershipStatus, OrgMemberStatus, OrgRole, SubscriptionStatus } from "@/lib/supabase/database.types";
import { cn } from "@/lib/utils";

const TONE = {
  green: "bg-emerald-600/10 text-emerald-700 dark:text-emerald-300 border-emerald-600/20",
  amber: "bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-500/30",
  red: "bg-destructive/10 text-destructive border-destructive/20",
  gray: "bg-muted text-muted-foreground border-border",
  blue: "bg-sky-500/10 text-sky-800 dark:text-sky-300 border-sky-500/30",
} as const;

function Tone({ tone, children }: { tone: keyof typeof TONE; children: React.ReactNode }) {
  return (
    <Badge variant="outline" className={cn("font-medium", TONE[tone])}>
      {children}
    </Badge>
  );
}

export function MembershipBadge({ status }: { status: MembershipStatus | null }) {
  if (!status) return <Tone tone="gray">No membership</Tone>;
  const tone = { active: "green", pending: "amber", inactive: "gray", expired: "red" } as const;
  return <Tone tone={tone[status]}>{status[0]!.toUpperCase() + status.slice(1)}</Tone>;
}

export const SUBSCRIPTION_LABEL: Record<SubscriptionStatus, string> = {
  active: "Active",
  trialing: "Trial",
  past_due: "Past due",
  unpaid: "Unpaid",
  incomplete: "Incomplete",
  incomplete_expired: "Expired",
  canceled: "Canceled",
  paused: "Paused",
};

export function SubscriptionBadge({ status, cancelAtPeriodEnd }: { status: SubscriptionStatus; cancelAtPeriodEnd?: boolean | null }) {
  const tone =
    status === "active" || status === "trialing"
      ? cancelAtPeriodEnd
        ? "amber"
        : "green"
      : status === "past_due" || status === "incomplete"
        ? "amber"
        : status === "unpaid"
          ? "red"
          : "gray";
  return <Tone tone={tone}>{cancelAtPeriodEnd && status === "active" ? "Cancels at period end" : SUBSCRIPTION_LABEL[status]}</Tone>;
}

export function RoleBadge({ role }: { role: OrgRole }) {
  return <Tone tone={role === "member" ? "gray" : "blue"}>{role[0]!.toUpperCase() + role.slice(1)}</Tone>;
}

export function MemberStatusBadge({ status }: { status: OrgMemberStatus }) {
  if (status === "active") return null;
  return <Tone tone={status === "suspended" ? "red" : "gray"}>{status === "suspended" ? "Suspended" : "Removed"}</Tone>;
}

/**
 * Pure dashboard calculations (no I/O) so they are unit-testable.
 *
 * MRR definition: the sum of recurring subscription amounts normalised to one
 * month (yearly / 12), counting subscriptions that are currently billing:
 * `active` and `past_due` (still owed, still entitled). `trialing` is excluded
 * because nothing is being charged yet. Only the organization's reporting
 * currency is included; MRR is never computed from historical payments.
 */
import type { BillingInterval, MembershipStatus, PaymentStatus, RecordSource, SubscriptionStatus } from "@/lib/supabase/database.types";

export type SubscriptionLite = {
  status: SubscriptionStatus;
  unit_amount_minor: number;
  quantity: number;
  billing_interval: BillingInterval;
  currency: string;
  source: RecordSource;
};
export type PaymentLite = { amount_minor: number; currency: string; status: PaymentStatus; paid_at: string | null; source: RecordSource };
export type MembershipLite = { user_id: string; status: MembershipStatus; plan_id: string | null; created_at: string };

const MRR_STATUSES: readonly SubscriptionStatus[] = ["active", "past_due"];

export function monthlyAmount(s: Pick<SubscriptionLite, "unit_amount_minor" | "quantity" | "billing_interval">) {
  const total = s.unit_amount_minor * s.quantity;
  return s.billing_interval === "year" ? Math.round(total / 12) : total;
}

export function computeMrr(subs: readonly SubscriptionLite[], currency: string) {
  let stripe = 0;
  let seed = 0;
  let count = 0;
  for (const s of subs) {
    if (!MRR_STATUSES.includes(s.status) || s.currency !== currency) continue;
    const amount = monthlyAmount(s);
    count += 1;
    if (s.source === "seed") seed += amount;
    else stripe += amount;
  }
  return { total: stripe + seed, stripe, seed, count };
}

/** Latest membership per user → counts by status. */
export function membershipCounts(rows: readonly MembershipLite[]) {
  const latest = new Map<string, MembershipLite>();
  for (const r of rows) {
    const prev = latest.get(r.user_id);
    // Current (active/pending) rows win; otherwise the most recent row.
    const isCurrent = (m: MembershipLite) => m.status === "active" || m.status === "pending";
    if (!prev || (isCurrent(r) && !isCurrent(prev)) || (isCurrent(r) === isCurrent(prev) && r.created_at > prev.created_at)) {
      latest.set(r.user_id, r);
    }
  }
  const counts: Record<MembershipStatus, number> = { active: 0, pending: 0, inactive: 0, expired: 0 };
  for (const m of latest.values()) counts[m.status] += 1;
  return counts;
}

/** UTC month keys (YYYY-MM) for the last `n` months ending at `now`, oldest first. */
export function monthKeys(n: number, now: Date) {
  const keys: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    keys.push(d.toISOString().slice(0, 7));
  }
  return keys;
}

export function monthLabel(key: string) {
  const [y, m] = key.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { month: "short", year: "2-digit", timeZone: "UTC" }).format(new Date(Date.UTC(y!, m! - 1, 1)));
}

/** Cumulative member count at the end of each month. */
export function growthSeries(joinedAt: readonly string[], months: readonly string[]) {
  const sorted = [...joinedAt].sort();
  return months.map((key) => {
    const end = endOfMonthIso(key);
    return { month: key, label: monthLabel(key), members: sorted.filter((d) => d < end).length };
  });
}

/** Succeeded payment totals per month, split by record source, in one currency. */
export function revenueSeries(payments: readonly PaymentLite[], months: readonly string[], currency: string) {
  const buckets = new Map(months.map((m) => [m, { stripe: 0, seed: 0 }]));
  for (const p of payments) {
    if (p.status !== "succeeded" || !p.paid_at || p.currency !== currency) continue;
    const bucket = buckets.get(p.paid_at.slice(0, 7));
    if (!bucket) continue;
    if (p.source === "seed") bucket.seed += p.amount_minor;
    else bucket.stripe += p.amount_minor;
  }
  return months.map((m) => ({ month: m, label: monthLabel(m), ...buckets.get(m)! }));
}

/** Active memberships per plan, largest first. */
export function planDistribution(rows: readonly MembershipLite[], planNames: ReadonlyMap<string, string>) {
  const counts = new Map<string, number>();
  for (const r of rows) {
    if (r.status !== "active") continue;
    const name = (r.plan_id && planNames.get(r.plan_id)) || "No plan";
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts.entries()].map(([plan, count]) => ({ plan, count })).sort((a, b) => b.count - a.count || a.plan.localeCompare(b.plan));
}

function endOfMonthIso(key: string) {
  const [y, m] = key.split("-").map(Number);
  return new Date(Date.UTC(y!, m!, 1)).toISOString();
}

export const RANGES = { "3m": 3, "6m": 6, "12m": 12 } as const;
export type RangeKey = keyof typeof RANGES;
export function parseRange(value: unknown): RangeKey {
  return typeof value === "string" && value in RANGES ? (value as RangeKey) : "6m";
}

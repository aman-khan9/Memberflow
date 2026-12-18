"use client";

import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatMoney } from "@/lib/format";

const axis = { stroke: "var(--muted-foreground)", fontSize: 12, tickLine: false, axisLine: false } as const;
const grid = <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="0" />;

function TooltipBox({ title, rows }: { title: string; rows: { label: string; value: string; color?: string }[] }) {
  return (
    <div className="rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
      <p className="mb-1 font-medium">{title}</p>
      {rows.map((r) => (
        <p key={r.label} className="flex items-center gap-2">
          {r.color && <span className="size-2 rounded-full" style={{ background: r.color }} aria-hidden />}
          <span className="text-muted-foreground">{r.label}</span>
          <span className="ml-auto font-medium tabular-nums">{r.value}</span>
        </p>
      ))}
    </div>
  );
}

export function GrowthChart({ data }: { data: { label: string; members: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -12 }} accessibilityLayer>
        {grid}
        <XAxis dataKey="label" {...axis} />
        <YAxis allowDecimals={false} {...axis} />
        <Tooltip
          cursor={{ stroke: "var(--muted-foreground)", strokeWidth: 1 }}
          content={({ active, payload, label }) =>
            active && payload?.length ? (
              <TooltipBox title={String(label)} rows={[{ label: "Members", value: String(payload[0]!.value) }]} />
            ) : null
          }
        />
        <Line type="monotone" dataKey="members" stroke="var(--series-1)" strokeWidth={2} dot={{ r: 4, strokeWidth: 2, fill: "var(--card)" }} activeDot={{ r: 5 }} />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function RevenueChart({ data, currency }: { data: { label: string; stripe: number; seed: number }[]; currency: string }) {
  return (
    <div className="flex flex-col gap-2">
      <ul className="flex gap-4 text-xs text-muted-foreground" aria-label="Legend">
        <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-[var(--series-1)]" aria-hidden />Stripe test payments</li>
        <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-[var(--series-2)]" aria-hidden />Seeded demo records</li>
      </ul>
      <ResponsiveContainer width="100%" height={220}>
        <BarChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 4 }} accessibilityLayer>
          {grid}
          <XAxis dataKey="label" {...axis} />
          <YAxis {...axis} tickFormatter={(v: number) => formatMoney(v, currency, { compact: true })} width={56} />
          <Tooltip
            cursor={{ fill: "var(--muted)", opacity: 0.6 }}
            content={({ active, payload, label }) => {
              if (!active || !payload?.length) return null;
              const row = payload[0]!.payload as { stripe: number; seed: number };
              return (
                <TooltipBox
                  title={String(label)}
                  rows={[
                    { label: "Stripe", value: formatMoney(row.stripe, currency), color: "var(--series-1)" },
                    { label: "Seeded", value: formatMoney(row.seed, currency), color: "var(--series-2)" },
                    { label: "Total", value: formatMoney(row.stripe + row.seed, currency) },
                  ]}
                />
              );
            }}
          />
          <Bar dataKey="stripe" stackId="r" fill="var(--series-1)" stroke="var(--card)" strokeWidth={2} maxBarSize={36} />
          <Bar dataKey="seed" stackId="r" fill="var(--series-2)" stroke="var(--card)" strokeWidth={2} radius={[4, 4, 0, 0]} maxBarSize={36} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function PlanChart({ data }: { data: { plan: string; count: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={Math.max(120, data.length * 44)}>
      <BarChart data={data} layout="vertical" margin={{ top: 0, right: 24, bottom: 0, left: 0 }} accessibilityLayer>
        <XAxis type="number" hide allowDecimals={false} />
        <YAxis type="category" dataKey="plan" width={110} {...axis} />
        <Tooltip
          cursor={{ fill: "var(--muted)", opacity: 0.6 }}
          content={({ active, payload }) =>
            active && payload?.length ? (
              <TooltipBox
                title={String((payload[0]!.payload as { plan: string }).plan)}
                rows={[{ label: "Active memberships", value: String(payload[0]!.value) }]}
              />
            ) : null
          }
        />
        <Bar dataKey="count" fill="var(--series-1)" radius={[0, 4, 4, 0]} maxBarSize={22} label={{ position: "right", fill: "var(--foreground)", fontSize: 12 }} />
      </BarChart>
    </ResponsiveContainer>
  );
}

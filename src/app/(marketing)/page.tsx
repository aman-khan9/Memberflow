import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { FEATURES } from "@/components/marketing/features";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export default function LandingPage() {
  return (
    <>
      <section className="mx-auto flex max-w-6xl flex-col items-center gap-6 px-4 pt-20 pb-16 text-center sm:pt-28">
        <Badge variant="secondary">Portfolio demo · fictional data</Badge>
        <h1 className="max-w-3xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
          Memberships, billing and member communication in one place
        </h1>
        <p className="max-w-2xl text-lg text-pretty text-muted-foreground">
          MemberFlow helps small businesses, clubs and gyms run memberships: invite members, sell recurring plans,
          publish announcements and see how the business is doing.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Button size="lg" nativeButton={false} render={<Link href="/signup" />}>
            Create an organization <ArrowRight aria-hidden />
          </Button>
          <Button size="lg" variant="outline" nativeButton={false} render={<Link href="/features" />}>
            See features
          </Button>
        </div>
        <ul className="flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-muted-foreground">
          {["Role-based access", "Stripe test-mode billing", "Row Level Security"].map((t) => (
            <li key={t} className="flex items-center gap-1.5">
              <Check className="size-4 text-emerald-600" aria-hidden /> {t}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="features-heading" className="border-t bg-muted/30">
        <div className="mx-auto max-w-6xl px-4 py-16">
          <h2 id="features-heading" className="mb-10 text-center text-2xl font-semibold tracking-tight">
            Built for the everyday work of running a membership business
          </h2>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, body }) => (
              <div key={title} className="flex flex-col gap-2 rounded-xl border bg-background p-5">
                <Icon className="size-5 text-primary" aria-hidden />
                <h3 className="font-medium">{title}</h3>
                <p className="text-sm text-muted-foreground">{body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto flex max-w-6xl flex-col items-center gap-4 px-4 py-16 text-center">
        <h2 className="text-2xl font-semibold tracking-tight">Three roles, clear boundaries</h2>
        <div className="grid w-full gap-4 text-left sm:grid-cols-3">
          {[
            ["Owner", "Organization settings, billing configuration, administrators and members."],
            ["Administrator", "Members, plans, announcements and reports. Cannot manage owners or billing settings."],
            ["Member", "Their own profile, membership, subscription, invoices and published announcements."],
          ].map(([role, desc]) => (
            <div key={role} className="rounded-xl border p-5">
              <p className="font-medium">{role}</p>
              <p className="mt-1 text-sm text-muted-foreground">{desc}</p>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

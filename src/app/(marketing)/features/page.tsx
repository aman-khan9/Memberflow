import { FEATURES } from "@/components/marketing/features";

export const metadata = { title: "Features" };

const DETAILS = [
  ["Authentication", "Email and password sign-up with email verification, password reset, and invitations that expire, work once, and must match the invited email address."],
  ["Organizations", "Belong to several organizations and switch between them. Roles are scoped to each organization."],
  ["Billing rules", "Prices come from the database, never from the browser. Paid access follows verified Stripe webhook state, not the checkout success page."],
  ["Audit history", "Invitations, role changes, membership changes, plan edits and announcements are recorded in an append-only audit log."],
  ["CSV export", "Export the member list for spreadsheets, with protection against spreadsheet formula injection."],
  ["Accessibility", "Keyboard navigation, visible focus states, light and dark themes, and responsive layouts."],
];

export default function FeaturesPage() {
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-12 px-4 py-16">
      <header className="flex max-w-2xl flex-col gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">Features</h1>
        <p className="text-muted-foreground">Everything in MemberFlow works end to end. Nothing is a mock-up.</p>
      </header>
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {FEATURES.map(({ icon: Icon, title, body }) => (
          <div key={title} className="flex flex-col gap-2 rounded-xl border p-5">
            <Icon className="size-5 text-primary" aria-hidden />
            <h2 className="font-medium">{title}</h2>
            <p className="text-sm text-muted-foreground">{body}</p>
          </div>
        ))}
      </div>
      <dl className="grid gap-6 sm:grid-cols-2">
        {DETAILS.map(([term, desc]) => (
          <div key={term} className="border-l-2 pl-4">
            <dt className="font-medium">{term}</dt>
            <dd className="mt-1 text-sm text-muted-foreground">{desc}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

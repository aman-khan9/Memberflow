export const metadata = { title: "FAQ" };

const FAQS = [
  ["Is this a real product?", "No. MemberFlow is a portfolio project that demonstrates full-stack engineering. It uses fictional data, and payments run in Stripe test mode."],
  ["Can I pay with a real card?", "No. Checkout runs in Stripe test mode. Use Stripe's test cards, for example 4242 4242 4242 4242 with any future expiry date and any CVC."],
  ["How is my organization's data kept separate?", "Every table is protected by PostgreSQL Row Level Security policies tied to your organization membership. The database enforces them even if application code has a bug."],
  ["What can administrators do?", "Manage members, plans, announcements and reports. Only owners can change roles, manage other owners, or link plans to Stripe prices."],
  ["How do invitations work?", "Owners and administrators create an invitation link for a specific email address. The link expires after 7 days, works once, and only for an account with that verified email address."],
  ["What happens when I cancel a subscription?", "Cancellation takes effect at the end of the paid period. You keep access until then, based on the subscription state Stripe reports."],
  ["Is there a desktop app?", "Yes. A lightweight Tauri desktop companion offers a dashboard, member directory and CSV export for staff, signing in with the same accounts."],
];

export default function FaqPage() {
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-8 px-4 py-16">
      <h1 className="text-3xl font-semibold tracking-tight">Frequently asked questions</h1>
      <div className="flex flex-col divide-y rounded-xl border">
        {FAQS.map(([q, a]) => (
          <details key={q} className="group p-5 [&_summary::-webkit-details-marker]:hidden">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium outline-none focus-visible:underline">
              {q}
              <span className="text-muted-foreground transition-transform group-open:rotate-45" aria-hidden>+</span>
            </summary>
            <p className="mt-3 text-sm text-muted-foreground">{a}</p>
          </details>
        ))}
      </div>
    </div>
  );
}

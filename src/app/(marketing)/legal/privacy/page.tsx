import { DemoLegal } from "@/components/marketing/demo-legal";

export const metadata = { title: "Privacy (demo)" };

export default function PrivacyPage() {
  return (
    <DemoLegal title="Privacy notice (demo)">
      <p>The demo stores the email address, display name and organization data you enter in a Supabase-hosted PostgreSQL database.</p>
      <p>Billing data is held by Stripe in test mode. MemberFlow stores only Stripe identifiers and amounts, never card numbers.</p>
      <p>Session cookies are used to keep you signed in. No analytics or advertising trackers are used.</p>
    </DemoLegal>
  );
}

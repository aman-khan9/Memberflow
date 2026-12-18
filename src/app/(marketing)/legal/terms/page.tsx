import { DemoLegal } from "@/components/marketing/demo-legal";

export const metadata = { title: "Terms (demo)" };

export default function TermsPage() {
  return (
    <DemoLegal title="Terms of use (demo)">
      <p>This demo is provided as-is for evaluation. Don&apos;t enter real personal information or real payment details.</p>
      <p>Accounts and data in the demo may be reset or deleted at any time without notice.</p>
      <p>Payments run in Stripe test mode. No real charges are made and no goods or services are provided.</p>
    </DemoLegal>
  );
}

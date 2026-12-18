import Link from "next/link";
import { Check } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata = { title: "Pricing" };

const TIERS = [
  { name: "Starter", price: "$0", note: "Illustrative", features: ["Up to 50 members", "Unlimited plans", "Announcements", "Member portal"] },
  { name: "Studio", price: "$29/mo", note: "Illustrative", features: ["Up to 500 members", "Everything in Starter", "Dashboard analytics", "CSV export"], highlight: true },
  { name: "Club", price: "$79/mo", note: "Illustrative", features: ["Unlimited members", "Everything in Studio", "Desktop companion", "Audit history"] },
];

export default function PricingPage() {
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-10 px-4 py-16">
      <header className="flex max-w-2xl flex-col gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">Pricing</h1>
        <p className="text-muted-foreground">
          MemberFlow is a portfolio demo and is not sold. The tiers below show how a product like this might be
          packaged. Creating an organization in this demo is free. Organizations set their own membership plans, which
          are billed in Stripe <strong>test mode</strong>, so no real money moves.
        </p>
      </header>
      <div className="grid gap-6 md:grid-cols-3">
        {TIERS.map((t) => (
          <Card key={t.name} className={t.highlight ? "ring-2 ring-primary" : undefined}>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>{t.name}</CardTitle>
                <Badge variant="outline">{t.note}</Badge>
              </div>
              <CardDescription className="text-2xl font-semibold text-foreground">{t.price}</CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="flex flex-col gap-2 text-sm">
                {t.features.map((f) => (
                  <li key={f} className="flex items-center gap-2">
                    <Check className="size-4 text-emerald-600" aria-hidden /> {f}
                  </li>
                ))}
              </ul>
            </CardContent>
            <CardFooter>
              <Button className="w-full" variant={t.highlight ? "default" : "outline"} nativeButton={false} render={<Link href="/signup" />}>
                Try the demo
              </Button>
            </CardFooter>
          </Card>
        ))}
      </div>
    </div>
  );
}

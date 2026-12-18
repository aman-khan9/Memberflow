import { PageHeader } from "@/components/app/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireOwner } from "@/lib/auth";
import { isStripeConfigured, isStripeLiveKey } from "@/lib/integrations";
import { createClient } from "@/lib/supabase/server";
import { SettingsForm } from "./settings-form";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const ctx = await requireOwner();
  const supabase = await createClient();
  const { data: org } = await supabase.from("organizations").select("name, slug, currency, settings, created_at").eq("id", ctx.org.id).single();
  const settings = (org?.settings ?? {}) as { contact_email?: string; description?: string };

  return (
    <>
      <PageHeader title="Organization settings" description="Only owners can change these settings." />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>General</CardTitle>
          </CardHeader>
          <CardContent>
            <SettingsForm name={org?.name ?? ""} contactEmail={settings.contact_email ?? ""} description={settings.description ?? ""} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Billing configuration</CardTitle>
            <CardDescription>Read-only details.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 text-sm">
            <div>
              <p className="text-muted-foreground">URL slug</p>
              <p className="font-mono">{org?.slug}</p>
            </div>
            <div>
              <p className="text-muted-foreground">Reporting currency</p>
              <p className="font-medium">{org?.currency.toUpperCase()}</p>
              <p className="text-xs text-muted-foreground">Fixed after creation so analytics never mix currencies.</p>
            </div>
            <div>
              <p className="text-muted-foreground">Stripe</p>
              <p className="font-medium">{isStripeConfigured()
                  ? "Connected (test mode)"
                  : isStripeLiveKey()
                    ? "Disabled: a live key is configured, and this demo only accepts Stripe test keys"
                    : "Not configured on this deployment"}</p>
              <p className="text-xs text-muted-foreground">Link plans to Stripe prices from the Plans page.</p>
            </div>
          </CardContent>
        </Card>
      </div>
    </>
  );
}

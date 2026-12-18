import Link from "next/link";
import { ArrowRight, MailOpen } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getUserOrgs, requireUser } from "@/lib/auth";
import { CreateOrgForm } from "./create-org-form";

export const metadata = { title: "Get started" };

export default async function OnboardingPage() {
  const user = await requireUser();
  const orgs = await getUserOrgs(user.id);

  return (
    <div className="flex flex-1 flex-col items-center gap-8 bg-muted/40 px-4 py-12">
      <Logo href="/dashboard" />
      <main className="flex w-full max-w-lg flex-col gap-6">
        {orgs.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>Your organizations</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              {orgs.map((o) => (
                <Link
                  key={o.id}
                  href="/dashboard"
                  className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm hover:bg-muted"
                >
                  <span className="font-medium">{o.name}</span>
                  <Badge variant="secondary" className="capitalize">{o.role}</Badge>
                </Link>
              ))}
            </CardContent>
          </Card>
        )}
        <Card>
          <CardHeader>
            <CardTitle><h1>Create an organization</h1></CardTitle>
            <CardDescription>You&apos;ll be its owner. You can invite administrators and members afterwards.</CardDescription>
          </CardHeader>
          <CardContent>
            <CreateOrgForm />
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-start gap-3">
            <MailOpen className="mt-0.5 size-5 text-muted-foreground" aria-hidden />
            <div className="flex flex-col gap-1">
              <CardTitle className="text-base">Joining an existing organization?</CardTitle>
              <CardDescription>
                Open the invitation link your administrator shared with you while signed in as <strong>{user.email}</strong>.
                Invitations only work for the email address they were sent to.
              </CardDescription>
            </div>
          </CardHeader>
        </Card>
        {orgs.length > 0 && (
          <Link href="/dashboard" className="inline-flex items-center gap-1 self-center text-sm text-muted-foreground hover:text-foreground">
            Go to the app <ArrowRight className="size-4" aria-hidden />
          </Link>
        )}
      </main>
    </div>
  );
}

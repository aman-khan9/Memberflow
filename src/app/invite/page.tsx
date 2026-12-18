import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/auth";
import { AcceptInviteForm } from "./accept-invite-form";

export const metadata = { title: "Accept invitation", robots: { index: false } };

export default async function InvitePage({ searchParams }: PageProps<"/invite">) {
  const user = await requireUser();
  const { token } = await searchParams;
  const valid = typeof token === "string" && token.length >= 32 && token.length <= 128;

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-8 bg-muted/40 px-4 py-12">
      <Logo />
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="text-xl"><h1>Accept invitation</h1></CardTitle>
          <CardDescription>
            You&apos;re signed in as <strong>{user.email}</strong>. The invitation must have been sent to this address.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {valid ? (
            <AcceptInviteForm token={token} />
          ) : (
            <p className="text-sm text-destructive" role="alert">
              This invitation link is incomplete. Ask your administrator to send a new one.
            </p>
          )}
          <Link href="/onboarding" className="text-center text-sm text-muted-foreground underline-offset-4 hover:underline">
            Not now
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}

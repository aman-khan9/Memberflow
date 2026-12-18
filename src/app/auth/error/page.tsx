import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata = { title: "Link problem" };

export default function AuthErrorPage() {
  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle><h1>This link didn&apos;t work</h1></CardTitle>
          <CardDescription>
            Links expire and can be used only once. Request a new one, or sign in if you&apos;ve already confirmed.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex gap-2">
          <Button nativeButton={false} render={<Link href="/login" />}>Sign in</Button>
          <Button variant="outline" nativeButton={false} render={<Link href="/forgot-password" />}>
            Reset password
          </Button>
        </CardContent>
      </Card>
    </main>
  );
}

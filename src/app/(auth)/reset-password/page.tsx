import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/auth";
import { ResetPasswordForm } from "./reset-password-form";

export const metadata = { title: "Choose a new password" };

export default async function ResetPasswordPage() {
  await requireUser();
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl"><h1>Choose a new password</h1></CardTitle>
        <CardDescription>You&apos;ll stay signed in on this device.</CardDescription>
      </CardHeader>
      <CardContent>
        <ResetPasswordForm />
      </CardContent>
    </Card>
  );
}

import { useState, type FormEvent } from "react";
import { signInSchema } from "@/lib/validation";
import type { Client } from "../lib/supabase";
import { Button, Input } from "../ui";

export function SignIn({ client }: { client: Client }) {
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string | undefined>>({});
  const [pending, setPending] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const parsed = signInSchema.safeParse(Object.fromEntries(new FormData(e.currentTarget)));
    if (!parsed.success) {
      const flat = parsed.error.flatten().fieldErrors;
      setFieldErrors({ email: flat.email?.[0], password: flat.password?.[0] });
      return;
    }
    setFieldErrors({});
    setPending(true);
    const { error } = await client.auth.signInWithPassword(parsed.data);
    setPending(false);
    setError(error ? "Incorrect email or password, or your email isn't confirmed yet." : null);
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold">MemberFlow</h1>
        <p className="text-sm text-[var(--muted)]">Desktop companion. Sign in with your MemberFlow account.</p>
      </div>
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        {error && <p role="alert" className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-600">{error}</p>}
        <Input label="Email" name="email" type="email" autoComplete="email" error={fieldErrors.email} />
        <Input label="Password" name="password" type="password" autoComplete="current-password" error={fieldErrors.password} />
        <Button type="submit" disabled={pending}>{pending ? "Signing in…" : "Sign in"}</Button>
      </form>
      <p className="text-xs text-[var(--muted)]">For security you&apos;ll sign in again each time the app starts.</p>
    </main>
  );
}

"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { publicEnv } from "@/lib/env";
import { authLimiter } from "@/lib/rate-limit";
import { clientIp } from "@/lib/request";
import { safeNextPath } from "@/lib/safe-redirect";
import type { ActionResult } from "@/lib/errors";
import {
  fieldErrors,
  forgotPasswordSchema,
  resetPasswordSchema,
  signInSchema,
  signUpSchema,
} from "@/lib/validation";

async function limited(action: string): Promise<ActionResult | null> {
  const { ok, retryAfterMs } = authLimiter.check(`${action}:${await clientIp()}`);
  return ok ? null : { ok: false, error: `Too many attempts. Try again in ${Math.ceil(retryAfterMs / 1000)} seconds.` };
}

export async function signIn(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const blocked = await limited("sign-in");
  if (blocked) return blocked;
  const parsed = signInSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: "Check the highlighted fields.", fieldErrors: fieldErrors(parsed.error) };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    if (error.code === "email_not_confirmed") {
      return { ok: false, error: "Confirm your email address first. Check your inbox for the verification link." };
    }
    // Same message for unknown email and wrong password (no account enumeration).
    return { ok: false, error: "Incorrect email or password." };
  }
  redirect(safeNextPath(formData.get("next")?.toString(), "/dashboard"));
}

export async function signUp(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const blocked = await limited("sign-up");
  if (blocked) return blocked;
  const parsed = signUpSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: "Check the highlighted fields.", fieldErrors: fieldErrors(parsed.error) };

  const next = safeNextPath(formData.get("next")?.toString(), "/onboarding");
  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { display_name: parsed.data.displayName },
      emailRedirectTo: `${publicEnv.NEXT_PUBLIC_SITE_URL}/auth/callback?next=${encodeURIComponent(next)}`,
    },
  });
  if (error) {
    if (error.code === "weak_password") return { ok: false, error: "That password is too weak. Choose a longer one." };
    if (error.code === "over_email_send_rate_limit") return { ok: false, error: "Too many emails sent. Try again later." };
    return { ok: false, error: "Could not create the account. Please try again." };
  }
  // Supabase returns success for existing emails too (no enumeration).
  return { ok: true, message: "Check your inbox for a link to confirm your email address." };
}

export async function requestPasswordReset(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const blocked = await limited("reset");
  if (blocked) return blocked;
  const parsed = forgotPasswordSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: "Enter a valid email address.", fieldErrors: fieldErrors(parsed.error) };

  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${publicEnv.NEXT_PUBLIC_SITE_URL}/auth/callback?next=/reset-password`,
  });
  // Always the same response, whether or not the account exists.
  return { ok: true, message: "If an account exists for that address, a reset link is on its way." };
}

export async function updatePassword(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const parsed = resetPasswordSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: "Check the highlighted fields.", fieldErrors: fieldErrors(parsed.error) };

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    if (error.code === "same_password") return { ok: false, error: "Choose a password you haven't used here before." };
    if (error.code === "reauthentication_needed") return { ok: false, error: "Sign in again before changing your password." };
    return { ok: false, error: "Could not update the password. Your reset link may have expired." };
  }
  return { ok: true, message: "Password updated." };
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

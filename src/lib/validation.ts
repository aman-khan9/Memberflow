/**
 * Zod schemas shared by server actions, route handlers and the desktop app.
 * Keep this module free of server-only imports.
 */
import { z } from "zod";

export const emailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email("Enter a valid email address"));

export const passwordSchema = z
  .string()
  .min(10, "Use at least 10 characters")
  .max(72, "Use at most 72 characters")
  .refine((v) => /[a-z]/i.test(v) && /\d/.test(v), "Include at least one letter and one number");

export const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Enter your password").max(72),
});

export const signUpSchema = z.object({
  displayName: z.string().trim().min(1, "Enter your name").max(80),
  email: emailSchema,
  password: passwordSchema,
});

export const forgotPasswordSchema = z.object({ email: emailSchema });

export const resetPasswordSchema = z
  .object({ password: passwordSchema, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "Passwords do not match" });

export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$/, "3–48 characters: lowercase letters, numbers and hyphens");

export const createOrganizationSchema = z.object({
  name: z.string().trim().min(2, "At least 2 characters").max(80),
  slug: slugSchema,
});

export const roleSchema = z.enum(["owner", "admin", "member"]);
export const uuidSchema = z.uuid();

export const inviteSchema = z.object({
  email: emailSchema,
  role: roleSchema,
});

/** Accepts "49", "49.5", "49.50" (two-decimal currencies) and returns minor units. */
export const moneyInputSchema = z
  .string()
  .trim()
  .regex(/^\d{1,6}(\.\d{1,2})?$/, "Enter an amount like 49 or 49.99")
  .transform((v) => {
    const [whole, frac = ""] = v.split(".");
    return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  });

export const planSchema = z.object({
  name: z.string().trim().min(2, "At least 2 characters").max(80),
  description: z
    .string()
    .trim()
    .max(500)
    .transform((v) => (v === "" ? null : v)),
  amount: moneyInputSchema,
  interval: z.enum(["month", "year"]),
  active: z.boolean(),
});

export const stripePriceIdSchema = z.string().trim().regex(/^price_[A-Za-z0-9]+$/, "Expected a Stripe price ID (price_…)");

export const announcementSchema = z.object({
  title: z.string().trim().min(3, "At least 3 characters").max(140),
  body: z.string().trim().min(1, "Write something").max(10000),
  publish: z.boolean(),
});

export const profileSchema = z.object({
  displayName: z.string().trim().min(1, "Enter your name").max(80),
});

export const memberNotesSchema = z.object({ notes: z.string().max(2000) });

export const organizationSettingsSchema = z.object({
  name: z.string().trim().min(2).max(80),
  contactEmail: z.union([emailSchema, z.literal("")]),
  description: z.string().trim().max(500),
});

/** Member list query params (URL search params). */
export const memberQuerySchema = z.object({
  q: z.string().trim().max(100).catch(""),
  role: z.enum(["all", "owner", "admin", "member"]).catch("all"),
  status: z.enum(["all", "active", "pending", "inactive", "expired", "none"]).catch("all"),
});

export type FieldErrors = Record<string, string[] | undefined>;

export function fieldErrors(error: z.ZodError): FieldErrors {
  return z.flattenError(error).fieldErrors as FieldErrors;
}

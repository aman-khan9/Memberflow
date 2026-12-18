import type { FieldErrors } from "@/lib/validation";

export type ActionResult<T = undefined> =
  | { ok: true; message?: string; data?: T }
  | { ok: false; error: string; fieldErrors?: FieldErrors };

export const initialActionState: ActionResult = { ok: true };

type PgLikeError = { code?: string; message?: string } | null | undefined;

/** Error codes raised deliberately by our SQL functions with user-safe messages. */
const SAFE_CODES = new Set(["42501", "P0001", "P0002", "22023", "28000"]);

const CONSTRAINT_MESSAGES: Record<string, string> = {
  organizations_slug_key: "That URL slug is already taken.",
  membership_plans_organization_id_name_key: "A plan with that name already exists.",
  memberships_one_current_idx: "This member already has a current membership.",
};

export function dbErrorMessage(error: PgLikeError, fallback = "Something went wrong. Please try again."): string {
  if (!error) return fallback;
  const message = error.message ?? "";
  for (const [constraint, friendly] of Object.entries(CONSTRAINT_MESSAGES)) {
    if (message.includes(constraint)) return friendly;
  }
  if (error.code && SAFE_CODES.has(error.code) && message) {
    return message.charAt(0).toUpperCase() + message.slice(1) + (message.endsWith(".") ? "" : ".");
  }
  if (error.code === "23505" && message === "already a member") return "This person is already a member.";
  if (error.code === "42501") return "You don't have permission to do that.";
  if (error.code === "23514") return "One of the values is not allowed.";
  return fallback;
}

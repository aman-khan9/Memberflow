import type {} from "../vite-env";
import { z } from "zod";

const schema = z.object({
  url: z.url(),
  key: z.string().min(10).refine((k) => !k.startsWith("sb_secret_") && !k.includes("service_role"), "Secret keys must never be bundled"),
});

/** Public configuration baked in at build time. Only the publishable key is allowed. */
export function readConfig() {
  const parsed = schema.safeParse({ url: import.meta.env.VITE_SUPABASE_URL, key: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY });
  return parsed.success ? parsed.data : null;
}

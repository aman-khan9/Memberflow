import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

export type Client = SupabaseClient<Database>;

/**
 * Session storage is in-memory only: tokens are never written to disk or
 * localStorage, so users sign in again after restarting the app. This trades
 * convenience for not keeping long-lived refresh tokens in plaintext.
 * (An OS keychain integration would be the next step; see docs/SECURITY.md.)
 */
function memoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
}

export function makeClient(url: string, key: string): Client {
  return createClient<Database>(url, key, {
    auth: { persistSession: true, storage: memoryStorage(), autoRefreshToken: true, detectSessionInUrl: false },
  });
}

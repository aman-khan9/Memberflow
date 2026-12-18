import { useEffect, useMemo, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { readConfig } from "./lib/config";
import { DEFAULT_PREFERENCES, getPreferences, setPreferences, type Preferences } from "./lib/native";
import { makeClient, type Client } from "./lib/supabase";
import { Shell } from "./views/Shell";
import { SignIn } from "./views/SignIn";

function applyTheme(theme: Preferences["theme"]) {
  const dark = theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
}

export function App() {
  const config = useMemo(() => readConfig(), []);
  const client = useMemo<Client | null>(() => (config ? makeClient(config.url, config.key) : null), [config]);
  const [session, setSession] = useState<Session | null>(null);
  const [prefs, setPrefs] = useState<Preferences>(DEFAULT_PREFERENCES);

  useEffect(() => {
    getPreferences().then(setPrefs).catch(() => setPrefs(DEFAULT_PREFERENCES));
  }, []);
  useEffect(() => applyTheme(prefs.theme), [prefs.theme]);
  useEffect(() => {
    if (!client) return;
    const { data } = client.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, [client]);

  const savePrefs = async (next: Preferences) => setPrefs(await setPreferences(next));

  if (!config || !client) {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-3 p-6">
        <h1 className="text-xl font-semibold">MemberFlow isn&apos;t configured</h1>
        <p className="text-sm text-[var(--muted)]">
          Set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> in <code>desktop/.env</code> and rebuild.
          Only the public, publishable key belongs here.
        </p>
      </main>
    );
  }

  return session ? (
    <Shell client={client} session={session} prefs={prefs} onPrefsChange={savePrefs} />
  ) : (
    <SignIn client={client} />
  );
}

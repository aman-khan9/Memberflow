import { useState } from "react";
import { isNative, notify, type Preferences } from "../lib/native";
import { Button, Card, Muted } from "../ui";

export function PreferencesView({ prefs, onChange }: { prefs: Preferences; onChange: (p: Preferences) => Promise<void> }) {
  const [message, setMessage] = useState<string | null>(null);
  const save = async (next: Preferences) => {
    try {
      await onChange(next);
      setMessage("Preferences saved.");
    } catch (e) {
      setMessage(typeof e === "string" ? e : "Couldn't save preferences.");
    }
  };

  return (
    <>
      <h1 className="text-xl font-semibold">Preferences</h1>
      <Card>
        <label className="flex items-center justify-between gap-4 text-sm">
          Theme
          <select className="rounded-lg border border-[var(--line)] bg-[var(--bg)] px-2 py-1" value={prefs.theme} onChange={(e) => save({ ...prefs, theme: e.target.value as Preferences["theme"] })}>
            <option value="system">System</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </label>
        <label className="flex items-center justify-between gap-4 text-sm">
          Rows per page
          <select className="rounded-lg border border-[var(--line)] bg-[var(--bg)] px-2 py-1" value={prefs.pageSize} onChange={(e) => save({ ...prefs, pageSize: Number(e.target.value) })}>
            {[10, 25, 50, 100].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <label className="flex items-center justify-between gap-4 text-sm">
          Desktop notifications
          <input type="checkbox" checked={prefs.notifications} onChange={(e) => save({ ...prefs, notifications: e.target.checked })} />
        </label>
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            disabled={!isNative() || !prefs.notifications}
            onClick={async () => setMessage((await notify("MemberFlow", "Notifications are working.")) ? "Test notification sent." : "Notifications are turned off.")}
          >
            Send test notification
          </Button>
          {message && <span role="status" className="text-sm text-[var(--muted)]">{message}</span>}
        </div>
        <Muted>Preferences are stored on this computer. Sign-in tokens are never saved to disk.</Muted>
      </Card>
    </>
  );
}

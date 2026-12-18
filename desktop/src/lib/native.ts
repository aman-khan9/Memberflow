import { invoke } from "@tauri-apps/api/core";
import type { ExportRow } from "./export-rows";

export type Preferences = {
  theme: "light" | "dark" | "system";
  pageSize: number;
  notifications: boolean;
  lastOrganizationId: string | null;
};

export const DEFAULT_PREFERENCES: Preferences = { theme: "system", pageSize: 25, notifications: true, lastOrganizationId: null };

/** True inside the Tauri webview; false when the UI is opened in a plain browser for development. */
export const isNative = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

let browserPrefs = DEFAULT_PREFERENCES;

export async function getPreferences(): Promise<Preferences> {
  return isNative() ? invoke<Preferences>("get_preferences") : browserPrefs;
}

export async function setPreferences(prefs: Preferences): Promise<Preferences> {
  if (!isNative()) return (browserPrefs = prefs);
  return invoke<Preferences>("set_preferences", { prefs });
}

/** Returns the saved path, or null if the user cancelled the dialog. */
export async function exportMembersCsv(rows: ExportRow[], suggestedName: string): Promise<string | null> {
  if (!isNative()) throw new Error("CSV export to disk is available in the desktop app.");
  return invoke<string | null>("export_members_csv", { rows, suggestedName });
}

export async function notify(title: string, body: string): Promise<boolean> {
  if (!isNative()) return false;
  return invoke<boolean>("notify", { title, body });
}

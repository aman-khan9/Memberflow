import type { OrgRole } from "@/lib/supabase/database.types";

export type NavIcon =
  | "dashboard"
  | "members"
  | "plans"
  | "announcements"
  | "audit"
  | "settings"
  | "portal"
  | "choose"
  | "billing"
  | "account";

export type NavItem = { href: string; label: string; icon: NavIcon };
export type NavSection = { title: string; items: NavItem[] };

export function navFor(role: OrgRole): NavSection[] {
  const sections: NavSection[] = [];
  if (role === "owner" || role === "admin") {
    sections.push({
      title: "Manage",
      items: [
        { href: "/dashboard", label: "Dashboard", icon: "dashboard" },
        { href: "/members", label: "Members", icon: "members" },
        { href: "/plans", label: "Plans", icon: "plans" },
        { href: "/announcements", label: "Announcements", icon: "announcements" },
        { href: "/audit", label: "Audit log", icon: "audit" },
        ...(role === "owner" ? [{ href: "/settings", label: "Settings", icon: "settings" as const }] : []),
      ],
    });
  }
  sections.push({
    title: "My membership",
    items: [
      { href: "/portal", label: "Overview", icon: "portal" },
      { href: "/portal/plans", label: "Choose a plan", icon: "choose" },
      { href: "/portal/billing", label: "Billing", icon: "billing" },
      { href: "/portal/announcements", label: "Announcements", icon: "announcements" },
    ],
  });
  sections.push({ title: "You", items: [{ href: "/account", label: "Account", icon: "account" }] });
  return sections;
}

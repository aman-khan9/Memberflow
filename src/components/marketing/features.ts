import { BarChart3, CreditCard, Megaphone, MonitorSmartphone, ShieldCheck, Users } from "lucide-react";

export const FEATURES = [
  {
    icon: Users,
    title: "Member management",
    body: "Invite members, assign plans, and search, filter, sort and export your member list. Every significant change is audited.",
  },
  {
    icon: CreditCard,
    title: "Subscriptions with Stripe",
    body: "Monthly and annual plans through Stripe Checkout. Members manage cards and cancellations in the Stripe Customer Portal.",
  },
  {
    icon: ShieldCheck,
    title: "Tenant isolation by default",
    body: "PostgreSQL Row Level Security keeps every organization's data separate, enforced in the database as well as in the app.",
  },
  {
    icon: BarChart3,
    title: "Dashboard analytics",
    body: "Monthly recurring revenue normalised across billing intervals, membership growth, plan mix and recent activity.",
  },
  {
    icon: Megaphone,
    title: "Announcements",
    body: "Draft, schedule and publish updates. Members see published announcements in their portal.",
  },
  {
    icon: MonitorSmartphone,
    title: "Members-only portal & desktop companion",
    body: "A protected portal for members, plus a lightweight Tauri desktop app for front-desk staff.",
  },
] as const;

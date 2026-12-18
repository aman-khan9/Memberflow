import { Logo } from "@/components/brand/logo";
import { MobileNav } from "@/components/app/mobile-nav";
import { navFor } from "@/components/app/nav";
import { OrgSwitcher } from "@/components/app/org-switcher";
import { SidebarNav } from "@/components/app/sidebar-nav";
import { UserMenu } from "@/components/app/user-menu";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { requireOrg } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const ctx = await requireOrg();
  const supabase = await createClient();
  const { data: profile } = await supabase.from("profiles").select("display_name").eq("id", ctx.user.id).maybeSingle();
  const sections = navFor(ctx.org.role);

  return (
    <div className="flex min-h-svh flex-1">
      <aside className="hidden w-64 shrink-0 flex-col gap-6 border-r bg-muted/30 p-4 lg:flex">
        <Logo href="/dashboard" className="px-3 pt-1" />
        <SidebarNav sections={sections} />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-background/90 px-4 backdrop-blur">
          <MobileNav sections={sections} />
          <OrgSwitcher orgs={ctx.orgs} current={ctx.org} />
          {ctx.org.isDemo && (
            <Badge variant="secondary" className="hidden sm:inline-flex">
              Demo data
            </Badge>
          )}
          <div className="ml-auto flex items-center gap-1">
            <ThemeToggle />
            <UserMenu email={ctx.user.email} name={profile?.display_name ?? null} />
          </div>
        </header>
        <main id="main" className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 p-4 sm:p-6 lg:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}

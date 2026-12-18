import Link from "next/link";
import { LogoMark } from "@/components/brand/logo";

export function SiteFooter() {
  return (
    <footer className="border-t">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <LogoMark className="size-5" />
          <span>MemberFlow is a portfolio demonstration project. All organizations and people shown are fictional.</span>
        </div>
        <nav aria-label="Legal" className="flex gap-4">
          <Link href="/legal/terms" className="hover:text-foreground">Terms (demo)</Link>
          <Link href="/legal/privacy" className="hover:text-foreground">Privacy (demo)</Link>
        </nav>
      </div>
    </footer>
  );
}

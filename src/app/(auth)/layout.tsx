import { Logo } from "@/components/brand/logo";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-8 bg-muted/40 px-4 py-12">
      <Logo />
      <main className="w-full max-w-sm">{children}</main>
      <p className="max-w-sm text-center text-xs text-muted-foreground">
        MemberFlow is a portfolio demonstration. Use fictional details only.
      </p>
    </div>
  );
}

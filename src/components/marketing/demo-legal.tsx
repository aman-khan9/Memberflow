export function DemoLegal({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <article className="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-16 text-sm leading-relaxed">
      <p role="note" className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-amber-900 dark:text-amber-200">
        <strong>Demo document.</strong> MemberFlow is a portfolio project, not a commercial service. This page is a
        placeholder, not a legally binding agreement.
      </p>
      <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
      {children}
    </article>
  );
}

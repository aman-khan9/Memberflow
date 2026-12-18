"use client";

import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function AppError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-4 rounded-xl border px-6 py-16 text-center">
      <TriangleAlert className="size-8 text-destructive" aria-hidden />
      <div className="flex flex-col gap-1">
        <h1 className="text-lg font-semibold">Something went wrong</h1>
        <p className="max-w-md text-sm text-muted-foreground">
          We couldn&apos;t load this page. Try again. If it keeps happening, the service may be unavailable.
        </p>
      </div>
      <Button onClick={reset}>Try again</Button>
    </div>
  );
}

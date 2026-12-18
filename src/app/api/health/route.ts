import { NextResponse } from "next/server";
import { isStripeConfigured, isSupabaseAdminConfigured } from "@/lib/integrations";

/** Liveness plus configuration presence (booleans only, never values). */
export function GET() {
  return NextResponse.json(
    { ok: true, stripeConfigured: isStripeConfigured(), serverKeyConfigured: isSupabaseAdminConfigured() },
    { headers: { "Cache-Control": "no-store" } },
  );
}

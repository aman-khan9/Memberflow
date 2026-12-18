import { NextResponse, type NextRequest } from "next/server";
import { isStripeConfigured, isSupabaseAdminConfigured } from "@/lib/integrations";
import { getStripe } from "@/lib/stripe/server";
import { handleStripeEvent, type SyncPayload } from "@/lib/stripe/webhook";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/database.types";
import { serverEnv } from "@/lib/env";

export async function POST(request: NextRequest) {
  if (!isStripeConfigured() || !isSupabaseAdminConfigured()) {
    return NextResponse.json({ error: "Billing is not configured" }, { status: 503 });
  }
  const signature = request.headers.get("stripe-signature");
  if (!signature) return NextResponse.json({ error: "Missing signature" }, { status: 400 });

  // The raw body is required for signature verification; do not parse JSON first.
  const rawBody = await request.text();
  const stripe = getStripe();
  let event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, serverEnv().STRIPE_WEBHOOK_SECRET);
  } catch {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  const db = createAdminClient();
  const rpcOrThrow = async <T,>(promise: PromiseLike<{ data: T | null; error: { message: string; code?: string } | null }>) => {
    const { data, error } = await promise;
    if (error) throw Object.assign(new Error(error.message), { code: error.code });
    return data as T;
  };

  const outcome = await handleStripeEvent(event, {
    retrieveSubscription: (id) => stripe.subscriptions.retrieve(id),
    retrieveInvoice: (id) => stripe.invoices.retrieve(id, { expand: ["payments"] }),
    claim: (id, type) => rpcOrThrow(db.rpc("claim_webhook_event", { p_event_id: id, p_event_type: type })),
    apply: (id, payload: SyncPayload) =>
      rpcOrThrow(db.rpc("apply_stripe_sync", { p_event_id: id, p_payload: payload as unknown as Json })),
    fail: async (id, error) => {
      await rpcOrThrow(db.rpc("fail_webhook_event", { p_event_id: id, p_error: error }));
    },
    ignore: async (id, reason) => {
      await rpcOrThrow(db.rpc("ignore_webhook_event", { p_event_id: id, p_reason: reason }));
    },
    now: () => Date.now(),
    // Logs carry IDs and outcomes only: never payloads, emails or secrets.
    log: (message, data) => console.info(`[stripe-webhook] ${message}`, data ?? {}),
  });
  return NextResponse.json(outcome.body, { status: outcome.status });
}

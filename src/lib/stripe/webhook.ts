import type Stripe from "stripe";
import type { SubscriptionStatus } from "@/lib/supabase/database.types";

export const HANDLED_EVENTS = new Set([
  "checkout.session.completed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "invoice.paid",
  "invoice.payment_failed",
]);

const SUBSCRIPTION_STATUSES = new Set<SubscriptionStatus>([
  "incomplete",
  "incomplete_expired",
  "trialing",
  "active",
  "past_due",
  "canceled",
  "unpaid",
  "paused",
]);

type InvoiceStatus = NonNullable<SyncPayload["invoice"]>["status"];
const INVOICE_STATUSES: readonly string[] = ["draft", "open", "paid", "uncollectible", "void"];
const isInterval = (v: unknown): v is "month" | "year" => v === "month" || v === "year";
const isInvoiceStatus = (v: unknown): v is InvoiceStatus => typeof v === "string" && INVOICE_STATUSES.includes(v);

/** Thrown when an event can never be applied (bad ownership, foreign object). Not retried. */
export class RejectedEventError extends Error {}

export type SyncPayload = {
  fetched_at: number;
  subscription: {
    id: string;
    organization_id: string;
    user_id: string;
    plan_id: string;
    customer_id: string;
    status: SubscriptionStatus;
    price_id: string;
    unit_amount: number;
    currency: string;
    interval: "month" | "year";
    quantity: number;
    current_period_start: number | null;
    current_period_end: number | null;
    cancel_at_period_end: boolean;
    canceled_at: number | null;
    start_date: number | null;
    ended_at: number | null;
  };
  invoice?: {
    id: string;
    customer_id: string | null;
    number: string | null;
    amount_due: number;
    amount_paid: number;
    currency: string;
    status: "draft" | "open" | "paid" | "uncollectible" | "void";
    hosted_invoice_url: string | null;
    period_start: number | null;
    period_end: number | null;
    payment_status: "succeeded" | "failed" | null;
    payment_intent_id: string | null;
    paid_at: number | null;
  };
};

export type WebhookDeps = {
  /** Always fetch the latest object from Stripe: event payloads can be stale or out of order. */
  retrieveSubscription(id: string): Promise<Stripe.Subscription>;
  retrieveInvoice(id: string): Promise<Stripe.Invoice>;
  claim(eventId: string, eventType: string): Promise<"process" | "duplicate" | "in_progress">;
  apply(eventId: string, payload: SyncPayload): Promise<string>;
  fail(eventId: string, error: string): Promise<void>;
  ignore(eventId: string, reason: string): Promise<void>;
  now(): number;
  log?(message: string, data?: Record<string, unknown>): void;
};

export type WebhookOutcome = { status: number; body: { received: true; result: string } | { error: string } };

const idOf = (v: string | { id: string } | null | undefined) => (typeof v === "string" ? v : (v?.id ?? null));

export function toSubscriptionPayload(sub: Stripe.Subscription): SyncPayload["subscription"] {
  const { organization_id, user_id, plan_id } = sub.metadata ?? {};
  if (!organization_id || !user_id || !plan_id) {
    throw new RejectedEventError("subscription was not created by MemberFlow checkout (missing metadata)");
  }
  if (sub.items.data.length !== 1) throw new RejectedEventError("subscriptions must have exactly one item");
  const item = sub.items.data[0]!;
  const price = item.price;
  const interval: unknown = price.recurring?.interval;
  if (!isInterval(interval)) throw new RejectedEventError("unsupported billing interval");
  if (price.unit_amount === null) throw new RejectedEventError("price has no fixed unit amount");
  if (!SUBSCRIPTION_STATUSES.has(sub.status as SubscriptionStatus)) throw new RejectedEventError(`unknown status ${sub.status}`);
  const customer = idOf(sub.customer);
  if (!customer) throw new RejectedEventError("subscription has no customer");

  return {
    id: sub.id,
    organization_id,
    user_id,
    plan_id,
    customer_id: customer,
    status: sub.status as SubscriptionStatus,
    price_id: price.id,
    unit_amount: price.unit_amount,
    currency: price.currency,
    interval,
    quantity: item.quantity ?? 1,
    current_period_start: item.current_period_start ?? null,
    current_period_end: item.current_period_end ?? null,
    cancel_at_period_end: sub.cancel_at_period_end,
    canceled_at: sub.canceled_at,
    start_date: sub.start_date,
    ended_at: sub.ended_at,
  };
}

export function toInvoicePayload(invoice: Stripe.Invoice, eventType: string): NonNullable<SyncPayload["invoice"]> {
  const status: unknown = invoice.status;
  if (!isInvoiceStatus(status)) throw new RejectedEventError(`unsupported invoice status ${String(status)}`);
  const payment = invoice.payments?.data.find((p) => p.payment.type === "payment_intent");
  const paymentStatus = eventType === "invoice.paid" || status === "paid" ? "succeeded" : eventType === "invoice.payment_failed" ? "failed" : null;
  return {
    id: invoice.id,
    customer_id: idOf(invoice.customer),
    number: invoice.number,
    amount_due: invoice.amount_due,
    amount_paid: invoice.amount_paid,
    currency: invoice.currency,
    status,
    hosted_invoice_url: invoice.hosted_invoice_url ?? null,
    period_start: invoice.period_start,
    period_end: invoice.period_end,
    payment_status: paymentStatus,
    payment_intent_id: payment ? idOf(payment.payment.payment_intent) : null,
    paid_at: invoice.status_transitions?.paid_at ?? null,
  };
}

function invoiceSubscriptionId(invoice: Stripe.Invoice): string | null {
  return idOf(invoice.parent?.subscription_details?.subscription);
}

/**
 * Process one signature-verified Stripe event. Returns the HTTP response for Stripe:
 * 2xx acknowledges (no retry); 5xx/409 asks Stripe to retry later.
 */
export async function handleStripeEvent(event: Stripe.Event, deps: WebhookDeps): Promise<WebhookOutcome> {
  const claim = await deps.claim(event.id, event.type);
  if (claim === "duplicate") return { status: 200, body: { received: true, result: "duplicate" } };
  if (claim === "in_progress") return { status: 409, body: { error: "event is being processed" } };

  if (!HANDLED_EVENTS.has(event.type)) {
    await deps.ignore(event.id, `unhandled event type ${event.type}`);
    return { status: 200, body: { received: true, result: "ignored" } };
  }

  try {
    let subscriptionId: string | null = null;
    let invoice: Stripe.Invoice | null = null;

    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        if (session.mode !== "subscription") {
          await deps.ignore(event.id, "checkout session is not a subscription");
          return { status: 200, body: { received: true, result: "ignored" } };
        }
        subscriptionId = idOf(session.subscription);
        break;
      }
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted":
        subscriptionId = (event.data.object as Stripe.Subscription).id;
        break;
      case "invoice.paid":
      case "invoice.payment_failed": {
        invoice = await deps.retrieveInvoice((event.data.object as Stripe.Invoice).id);
        subscriptionId = invoiceSubscriptionId(invoice);
        break;
      }
    }

    if (!subscriptionId) {
      await deps.ignore(event.id, "event is not linked to a subscription");
      return { status: 200, body: { received: true, result: "ignored" } };
    }

    const fetchedAt = deps.now();
    const subscription = await deps.retrieveSubscription(subscriptionId);
    const payload: SyncPayload = {
      fetched_at: fetchedAt,
      subscription: toSubscriptionPayload(subscription),
      ...(invoice ? { invoice: toInvoicePayload(invoice, event.type) } : {}),
    };
    const result = await deps.apply(event.id, payload);
    deps.log?.("stripe event applied", { id: event.id, type: event.type, result });
    return { status: 200, body: { received: true, result } };
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown error";
    const code = (error as { code?: string }).code;
    if (error instanceof RejectedEventError || code === "MF001") {
      // Permanent: record and acknowledge so Stripe stops retrying.
      await deps.ignore(event.id, `rejected: ${message}`.slice(0, 500));
      deps.log?.("stripe event rejected", { id: event.id, type: event.type, reason: message });
      return { status: 200, body: { received: true, result: "rejected" } };
    }
    // Transient: leave retryable. Only a short summary is stored; no payload or secrets.
    await deps.fail(event.id, message.slice(0, 500)).catch(() => undefined);
    deps.log?.("stripe event failed", { id: event.id, type: event.type });
    return { status: 500, body: { error: "processing failed; will retry" } };
  }
}

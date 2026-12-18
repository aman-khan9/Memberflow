import "server-only";
import Stripe from "stripe";
import { serverEnv } from "@/lib/env";

let stripe: Stripe | undefined;

/** Lazily constructed so builds don't require Stripe secrets. */
export function getStripe() {
  stripe ??= new Stripe(serverEnv().STRIPE_SECRET_KEY, { typescript: true });
  return stripe;
}

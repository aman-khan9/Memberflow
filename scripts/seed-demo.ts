/**
 * Seed the fictional demo organization ("Northside Climbing Collective").
 *
 *   node --env-file=.env.local scripts/seed-demo.ts           # create if missing
 *   node --env-file=.env.local scripts/seed-demo.ts --reset   # purge demo tenant and recreate
 *
 * Requires:
 *   NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY  (service role: bypasses RLS; local use only)
 *   SEED_DEMO_PASSWORD   password for all demo accounts (min 12 chars; never committed)
 *   SEED_ALLOW_REMOTE=yes  required when the URL is not a local Supabase stack
 *
 * Auth users are created through the supported Auth Admin API (no SQL inserts
 * into auth.users). All people and data are fictional. Seeded billing rows are
 * marked source = 'seed' and use fake Stripe-like IDs; they never touch Stripe.
 */
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/lib/supabase/database.types";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const secret = process.env.SUPABASE_SECRET_KEY ?? "";
const password = process.env.SEED_DEMO_PASSWORD ?? "";
const reset = process.argv.includes("--reset");

function fail(message: string): never {
  console.error(`seed-demo: ${message}`);
  process.exit(1);
}

if (!url || !secret || /x{3,}/.test(secret)) fail("set NEXT_PUBLIC_SUPABASE_URL and a real SUPABASE_SECRET_KEY");
if (password.length < 12) fail("set SEED_DEMO_PASSWORD (at least 12 characters)");
const host = new URL(url).hostname;
if (!["127.0.0.1", "localhost"].includes(host) && process.env.SEED_ALLOW_REMOTE !== "yes") {
  fail(`refusing to seed remote project ${host}; set SEED_ALLOW_REMOTE=yes if this is your disposable demo project`);
}

const db = createClient<Database>(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
const DOMAIN = "demo.memberflow.example";
const SLUG = "demo-northside";
const DAY = 86_400_000;

const people = [
  { key: "owner", name: "Riley Owner", role: "owner" },
  { key: "admin", name: "Sam Admin", role: "admin" },
  { key: "member", name: "Jordan Member", role: "member" },
  ...[
    "Avery Quinn", "Blake Hart", "Casey Lin", "Devon Price", "Emery Stone", "Finley Brook", "Harper Vale",
    "Indy Moss", "Jules Park", "Kai Rivers", "Lane Ortiz", "Morgan Ash", "Noel Banks", "Parker Fox", "Reese Kim",
  ].map((name) => ({ key: name.split(" ")[0]!.toLowerCase(), name, role: "member" as const })),
] as const;

async function check<T>(label: string, p: PromiseLike<{ data: T; error: { message: string } | null }>): Promise<NonNullable<T>> {
  const { data, error } = await p;
  if (error) fail(`${label}: ${error.message}`);
  return data as NonNullable<T>;
}

async function ensureUser(email: string, name: string): Promise<string> {
  const created = await db.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { display_name: name } });
  if (!created.error) return created.data.user.id;
  // Already exists: find it (demo scale, first pages suffice).
  for (let page = 1; page <= 10; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error) fail(`listUsers: ${error.message}`);
    const found = data.users.find((u) => u.email === email);
    if (found) {
      await db.auth.admin.updateUserById(found.id, { password, email_confirm: true });
      return found.id;
    }
    if (data.users.length < 200) break;
  }
  fail(`could not create or find ${email}: ${created.error.message}`);
}

async function main() {
  const { data: existing, error: findError } = await db.from("organizations").select("id").eq("slug", SLUG).maybeSingle();
  if (findError) fail(`find org: ${findError.message}`);
  if (existing && !reset) {
    console.log("Demo organization already exists. Use --reset to recreate it.");
    return;
  }
  if (existing) {
    await check("reset", db.rpc("reset_demo_organization", { p_org: existing.id }));
    console.log("Previous demo tenant purged.");
  }

  const ids: Record<string, string> = {};
  for (const p of people) ids[p.key] = await ensureUser(`${p.key}@${DOMAIN}`, p.name);

  const org = await check(
    "create org",
    db
      .from("organizations")
      .insert({
        name: "Northside Climbing Collective",
        slug: SLUG,
        currency: "usd",
        is_demo: true,
        settings: { contact_email: `hello@${DOMAIN}`, description: "A fictional community climbing gym used for the MemberFlow demo." },
      })
      .select("id")
      .single(),
  );

  const now = Date.now();
  await check(
    "members",
    db.from("organization_members").insert(
      people.map((p, i) => ({
        organization_id: org.id,
        user_id: ids[p.key]!,
        role: p.role,
        status: "active",
        joined_at: new Date(now - (360 - i * 19) * DAY).toISOString(),
      })),
    ),
  );

  const plans = await check(
    "plans",
    db
      .from("membership_plans")
      .insert([
        { organization_id: org.id, name: "Monthly", description: "Unlimited climbing, billed monthly.", amount_minor: 4900, currency: "usd", billing_interval: "month" },
        { organization_id: org.id, name: "Annual", description: "Twelve months for the price of ten.", amount_minor: 49000, currency: "usd", billing_interval: "year" },
        { organization_id: org.id, name: "Off-peak", description: "Weekdays before 4pm.", amount_minor: 2900, currency: "usd", billing_interval: "month" },
      ])
      .select("id, name, amount_minor, billing_interval"),
  );
  const plan = (name: string) => plans.find((p) => p.name === name)!;

  // Members (excluding owner/admin): a mix of paid (seeded), manual, expired and none.
  const members = people.filter((p) => p.role === "member");
  for (const [i, p] of members.entries()) {
    const userId = ids[p.key]!;
    const chosen = plan(["Monthly", "Annual", "Off-peak"][i % 3]!);
    const startedDaysAgo = 300 - i * 15;
    const start = new Date(now - startedDaysAgo * DAY).toISOString();
    const kind = i % 6 === 5 ? "expired" : i % 6 === 4 ? "none" : i % 6 === 3 ? "manual" : "paid";
    if (kind === "none") continue;

    const status = kind === "expired" ? "expired" : "active";
    const membership = await check(
      "membership",
      db
        .from("memberships")
        .insert({
          organization_id: org.id,
          user_id: userId,
          plan_id: chosen.id,
          status,
          source: kind === "manual" ? "manual" : "seed",
          start_at: start,
          end_at: kind === "expired" ? new Date(now - 20 * DAY).toISOString() : null,
        })
        .select("id")
        .single(),
    );
    if (kind === "manual") continue;

    const sub = await check(
      "subscription",
      db
        .from("subscriptions")
        .insert({
          organization_id: org.id,
          user_id: userId,
          membership_id: membership.id,
          plan_id: chosen.id,
          source: "seed",
          stripe_customer_id: `cus_seed${i}`,
          stripe_subscription_id: `sub_seed${i}`,
          stripe_price_id: `price_seed${chosen.billing_interval}`,
          status: kind === "expired" ? "canceled" : "active",
          unit_amount_minor: chosen.amount_minor,
          currency: "usd",
          billing_interval: chosen.billing_interval,
          current_period_start: new Date(now - 10 * DAY).toISOString(),
          current_period_end: new Date(now + (chosen.billing_interval === "year" ? 355 : 20) * DAY).toISOString(),
          canceled_at: kind === "expired" ? new Date(now - 20 * DAY).toISOString() : null,
        })
        .select("id")
        .single(),
    );

    // Historical paid invoices + payments, one per billing period.
    const periodDays = chosen.billing_interval === "year" ? 365 : 30;
    const lastPaid = kind === "expired" ? now - 50 * DAY : now;
    for (let t = now - startedDaysAgo * DAY, n = 1; t <= lastPaid; t += periodDays * DAY, n++) {
      const invoice = await check(
        "invoice",
        db
          .from("invoices")
          .insert({
            organization_id: org.id,
            user_id: userId,
            subscription_id: sub.id,
            source: "seed",
            stripe_invoice_id: `in_seed${i}x${n}`,
            number: `DEMO-${String(i).padStart(2, "0")}-${n}`,
            amount_due_minor: chosen.amount_minor,
            amount_paid_minor: chosen.amount_minor,
            currency: "usd",
            status: "paid",
            period_start: new Date(t).toISOString(),
            period_end: new Date(t + periodDays * DAY).toISOString(),
            created_at: new Date(t).toISOString(),
          })
          .select("id")
          .single(),
      );
      await check(
        "payment",
        db.from("payments").insert({
          organization_id: org.id,
          user_id: userId,
          subscription_id: sub.id,
          invoice_id: invoice.id,
          source: "seed",
          amount_minor: chosen.amount_minor,
          currency: "usd",
          status: "succeeded",
          paid_at: new Date(t).toISOString(),
        }),
      );
    }
  }

  await check(
    "announcements",
    db.from("announcements").insert([
      { organization_id: org.id, author_id: ids.admin!, title: "New bouldering wall opens Monday", body: "Our refreshed bouldering area opens next week with 40 new problems. See you there!", published_at: new Date(now - 3 * DAY).toISOString() },
      { organization_id: org.id, author_id: ids.owner!, title: "Holiday opening hours", body: "We close at 6pm on public holidays. Regular hours resume the next day.", published_at: new Date(now - 14 * DAY).toISOString() },
      { organization_id: org.id, author_id: ids.admin!, title: "Draft: summer youth camp", body: "Details coming soon.", published_at: null },
    ]),
  );

  console.log("Demo organization seeded.");
  console.log(`Accounts: owner@${DOMAIN}, admin@${DOMAIN}, member@${DOMAIN} (+15 members); password from SEED_DEMO_PASSWORD.`);
}

await main();

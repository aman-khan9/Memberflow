-- Stripe webhook synchronisation.
-- The webhook route verifies the signature, re-fetches the current object
-- state from the Stripe API, then calls apply_stripe_sync(), which validates
-- ownership and writes subscriptions, memberships, invoices and payments AND
-- marks the event processed in ONE transaction. If anything fails, nothing is
-- committed and the event stays retryable.
--
-- Ordering: payload.fetched_at (ms epoch, taken when the route fetched state
-- from Stripe) is stored in subscriptions.stripe_synced_at; an older snapshot
-- never overwrites a newer one, regardless of event delivery order.


-- Map Stripe subscription status to the membership entitlement.
-- Mirrors membershipStatusFor() in src/lib/stripe/entitlements.ts.
create function private.membership_status_for(p_status public.subscription_status)
returns public.membership_status
language sql
immutable
set search_path = ''
as $$
  select case p_status
    when 'active' then 'active'
    when 'trialing' then 'active'
    when 'past_due' then 'active'     -- grace period while Stripe retries payment
    when 'incomplete' then 'pending'  -- first payment not yet confirmed
    when 'unpaid' then 'inactive'
    when 'paused' then 'inactive'
    when 'canceled' then 'expired'
    when 'incomplete_expired' then 'expired'
  end::public.membership_status;
$$;

-- ---------------------------------------------------------------------------
-- Event claim / failure / ignore
-- ---------------------------------------------------------------------------
create function public.claim_webhook_event(p_event_id text, p_event_type text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rows integer;
  v_event public.webhook_events;
begin
  insert into public.webhook_events (stripe_event_id, event_type, processing_status, locked_at)
  values (p_event_id, p_event_type, 'processing', now())
  on conflict (stripe_event_id) do nothing;
  get diagnostics v_rows = row_count;
  if v_rows = 1 then
    return 'process';
  end if;

  select * into v_event from public.webhook_events where stripe_event_id = p_event_id for update;
  if v_event.processing_status in ('processed', 'ignored') then
    return 'duplicate';
  end if;
  if v_event.processing_status = 'processing' and v_event.locked_at > now() - interval '2 minutes' then
    return 'in_progress';
  end if;

  -- Failed, or a stale lock from a crashed worker: take it over.
  update public.webhook_events
     set processing_status = 'processing', locked_at = now(), attempts = attempts + 1
   where stripe_event_id = p_event_id;
  return 'process';
end;
$$;

create function public.fail_webhook_event(p_event_id text, p_error text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.webhook_events
     set processing_status = 'failed', locked_at = null, error_summary = left(coalesce(p_error, 'unknown error'), 500)
   where stripe_event_id = p_event_id and processing_status = 'processing';
$$;

create function public.ignore_webhook_event(p_event_id text, p_reason text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.webhook_events
     set processing_status = 'ignored', locked_at = null, processed_at = now(),
         error_summary = left(coalesce(p_reason, ''), 500)
   where stripe_event_id = p_event_id and processing_status = 'processing';
$$;

-- ---------------------------------------------------------------------------
-- Apply verified Stripe state
-- ---------------------------------------------------------------------------
create function public.apply_stripe_sync(p_event_id text, p_payload jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event public.webhook_events;
  s jsonb := p_payload -> 'subscription';
  inv jsonb := p_payload -> 'invoice';
  v_org uuid;
  v_user uuid;
  v_plan_id uuid;
  v_plan public.membership_plans;
  v_org_currency text;
  v_customer text;
  v_status public.subscription_status;
  v_price text;
  v_synced_at timestamptz := to_timestamp((p_payload ->> 'fetched_at')::double precision / 1000);
  v_existing public.subscriptions;
  v_sub_id uuid;
  v_membership_id uuid;
  v_mstatus public.membership_status;
  v_period_end timestamptz;
  v_invoice_id uuid;
  v_result text := 'applied';
begin
  select * into v_event from public.webhook_events where stripe_event_id = p_event_id for update;
  if not found or v_event.processing_status <> 'processing' then
    raise exception 'event % is not claimed for processing', p_event_id using errcode = 'P0001';
  end if;
  if s is null or v_synced_at is null then
    raise exception 'rejected: payload missing subscription or fetched_at' using errcode = 'MF001';
  end if;

  begin
    v_org := (s ->> 'organization_id')::uuid;
    v_user := (s ->> 'user_id')::uuid;
    v_plan_id := (s ->> 'plan_id')::uuid;
  exception when invalid_text_representation then
    raise exception 'rejected: malformed ownership metadata' using errcode = 'MF001';
  end;
  v_customer := s ->> 'customer_id';
  v_status := (s ->> 'status')::public.subscription_status;
  v_price := s ->> 'price_id';

  -- Ownership: metadata must agree with the server-created customer mapping.
  if not exists (select 1 from public.organization_members where organization_id = v_org and user_id = v_user) then
    raise exception 'rejected: user is not a member of the organization' using errcode = 'MF001';
  end if;
  if not exists (
    select 1 from public.billing_customers
    where organization_id = v_org and user_id = v_user and stripe_customer_id = v_customer
  ) then
    raise exception 'rejected: customer does not match the organization/user mapping' using errcode = 'MF001';
  end if;

  select * into v_plan from public.membership_plans where organization_id = v_org and id = v_plan_id;
  if not found then
    raise exception 'rejected: plan does not belong to the organization' using errcode = 'MF001';
  end if;
  select currency into v_org_currency from public.organizations where id = v_org;
  if (s ->> 'currency') <> v_org_currency then
    raise exception 'rejected: currency does not match the organization' using errcode = 'MF001';
  end if;

  select * into v_existing from public.subscriptions where stripe_subscription_id = s ->> 'id' for update;
  if found then
    if v_existing.organization_id <> v_org or v_existing.user_id <> v_user then
      raise exception 'rejected: subscription is owned by a different member' using errcode = 'MF001';
    end if;
    if v_price <> v_existing.stripe_price_id and v_price is distinct from v_plan.stripe_price_id then
      raise exception 'rejected: price is not linked to the plan' using errcode = 'MF001';
    end if;
  elsif v_price is distinct from v_plan.stripe_price_id then
    raise exception 'rejected: price is not linked to the plan' using errcode = 'MF001';
  end if;

  v_period_end := to_timestamp(nullif(s ->> 'current_period_end', '')::double precision);
  v_mstatus := private.membership_status_for(v_status);

  if v_existing.id is not null and v_existing.stripe_synced_at is not null and v_existing.stripe_synced_at > v_synced_at then
    -- A newer snapshot is already stored: keep it, but still record any invoice below.
    v_result := 'stale';
    v_sub_id := v_existing.id;
  else
    -- Upsert subscription.
    insert into public.subscriptions (
      organization_id, user_id, plan_id, source, stripe_customer_id, stripe_subscription_id, stripe_price_id,
      status, unit_amount_minor, currency, billing_interval, quantity,
      current_period_start, current_period_end, cancel_at_period_end, canceled_at, stripe_synced_at
    ) values (
      v_org, v_user, v_plan.id, 'stripe', v_customer, s ->> 'id', v_price,
      v_status, (s ->> 'unit_amount')::integer, s ->> 'currency', (s ->> 'interval')::public.billing_interval,
      coalesce((s ->> 'quantity')::integer, 1),
      to_timestamp(nullif(s ->> 'current_period_start', '')::double precision), v_period_end,
      coalesce((s ->> 'cancel_at_period_end')::boolean, false),
      to_timestamp(nullif(s ->> 'canceled_at', '')::double precision), v_synced_at
    )
    on conflict (stripe_subscription_id) do update set
      plan_id = excluded.plan_id,
      stripe_price_id = excluded.stripe_price_id,
      status = excluded.status,
      unit_amount_minor = excluded.unit_amount_minor,
      billing_interval = excluded.billing_interval,
      quantity = excluded.quantity,
      current_period_start = excluded.current_period_start,
      current_period_end = excluded.current_period_end,
      cancel_at_period_end = excluded.cancel_at_period_end,
      canceled_at = excluded.canceled_at,
      stripe_synced_at = excluded.stripe_synced_at
    returning id, membership_id into v_sub_id, v_membership_id;

    -- Synchronise the membership entitlement.
    if v_mstatus in ('active', 'pending') then
      -- A paid entitlement supersedes any other current membership.
      update public.memberships
         set status = 'inactive', end_at = now()
       where organization_id = v_org and user_id = v_user
         and status in ('active', 'pending')
         and id is distinct from v_membership_id;
    end if;

    if v_membership_id is null then
      insert into public.memberships (organization_id, user_id, plan_id, status, source, start_at, end_at)
      values (
        v_org, v_user, v_plan.id, v_mstatus, 'stripe',
        coalesce(to_timestamp(nullif(s ->> 'start_date', '')::double precision), now()),
        case when v_mstatus = 'expired' then coalesce(to_timestamp(nullif(s ->> 'ended_at', '')::double precision), now())
             else v_period_end end
      )
      returning id into v_membership_id;
      update public.subscriptions set membership_id = v_membership_id where id = v_sub_id;
    else
      update public.memberships
         set status = v_mstatus,
             plan_id = v_plan.id,
             end_at = case when v_mstatus = 'expired'
                           then coalesce(to_timestamp(nullif(s ->> 'ended_at', '')::double precision), now())
                           else v_period_end end
       where id = v_membership_id;
    end if;
  end if;

  -- Invoice and payment (idempotent upserts keyed by Stripe IDs).
  if inv is not null then
    if inv ->> 'customer_id' is distinct from v_customer then
      raise exception 'rejected: invoice customer does not match the subscription' using errcode = 'MF001';
    end if;
    insert into public.invoices (
      organization_id, user_id, subscription_id, source, stripe_invoice_id, number,
      amount_due_minor, amount_paid_minor, currency, status, hosted_invoice_url, period_start, period_end
    ) values (
      v_org, v_user, v_sub_id, 'stripe', inv ->> 'id', inv ->> 'number',
      (inv ->> 'amount_due')::integer, (inv ->> 'amount_paid')::integer, inv ->> 'currency',
      (inv ->> 'status')::public.invoice_status, inv ->> 'hosted_invoice_url',
      to_timestamp(nullif(inv ->> 'period_start', '')::double precision),
      to_timestamp(nullif(inv ->> 'period_end', '')::double precision)
    )
    on conflict (stripe_invoice_id) do update set
      amount_due_minor = excluded.amount_due_minor,
      amount_paid_minor = excluded.amount_paid_minor,
      -- Never move a paid invoice back to open because of a late event.
      status = case when public.invoices.status = 'paid' then public.invoices.status else excluded.status end,
      hosted_invoice_url = coalesce(excluded.hosted_invoice_url, public.invoices.hosted_invoice_url),
      number = coalesce(excluded.number, public.invoices.number)
    returning id into v_invoice_id;

    if inv ->> 'payment_status' in ('succeeded', 'failed') then
      insert into public.payments (
        organization_id, user_id, subscription_id, invoice_id, source, stripe_payment_intent_id,
        amount_minor, currency, status, paid_at
      ) values (
        v_org, v_user, v_sub_id, v_invoice_id, 'stripe', nullif(inv ->> 'payment_intent_id', ''),
        case when inv ->> 'payment_status' = 'succeeded' then (inv ->> 'amount_paid')::integer
             else (inv ->> 'amount_due')::integer end,
        inv ->> 'currency', (inv ->> 'payment_status')::public.payment_status,
        case when inv ->> 'payment_status' = 'succeeded'
             then coalesce(to_timestamp(nullif(inv ->> 'paid_at', '')::double precision), now()) end
      )
      on conflict (invoice_id) do update set
        status = case when public.payments.status = 'succeeded' then public.payments.status else excluded.status end,
        amount_minor = case when public.payments.status = 'succeeded' then public.payments.amount_minor else excluded.amount_minor end,
        paid_at = coalesce(public.payments.paid_at, excluded.paid_at),
        stripe_payment_intent_id = coalesce(public.payments.stripe_payment_intent_id, excluded.stripe_payment_intent_id);
    end if;
  end if;

  perform private.write_audit(v_org, 'billing.synced', 'subscription', s ->> 'id',
    jsonb_build_object('event_type', v_event.event_type, 'status', v_status, 'result', v_result));

  update public.webhook_events
     set processing_status = 'processed', processed_at = now(), locked_at = null, error_summary = null
   where stripe_event_id = p_event_id;
  return v_result;
end;
$$;

revoke all on function
  public.claim_webhook_event(text, text),
  public.fail_webhook_event(text, text),
  public.ignore_webhook_event(text, text),
  public.apply_stripe_sync(text, jsonb)
from public, anon, authenticated;

grant execute on function
  public.claim_webhook_event(text, text),
  public.fail_webhook_event(text, text),
  public.ignore_webhook_event(text, text),
  public.apply_stripe_sync(text, jsonb)
to service_role;

revoke all on function private.membership_status_for(public.subscription_status) from public, anon, authenticated;

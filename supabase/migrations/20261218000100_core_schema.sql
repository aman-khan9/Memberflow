-- MemberFlow core schema
-- Tenancy: every business table carries organization_id. Child rows reference
-- parents through composite (organization_id, id) foreign keys so a row can
-- never point at another tenant's data, even if application code is wrong.

create schema if not exists private;
revoke all on schema private from public;

-- ---------------------------------------------------------------------------
-- Enumerations
-- ---------------------------------------------------------------------------
create type public.org_role as enum ('owner', 'admin', 'member');
create type public.org_member_status as enum ('active', 'suspended', 'removed');
create type public.membership_status as enum ('pending', 'active', 'inactive', 'expired');
create type public.billing_interval as enum ('month', 'year');
create type public.record_source as enum ('manual', 'stripe', 'seed');
-- Mirrors Stripe's subscription statuses.
create type public.subscription_status as enum (
  'incomplete', 'incomplete_expired', 'trialing', 'active',
  'past_due', 'canceled', 'unpaid', 'paused'
);
create type public.invoice_status as enum ('draft', 'open', 'paid', 'uncollectible', 'void');
create type public.payment_status as enum ('pending', 'succeeded', 'failed', 'refunded');
create type public.webhook_processing_status as enum ('processing', 'processed', 'failed', 'ignored');

-- ---------------------------------------------------------------------------
-- updated_at trigger
-- ---------------------------------------------------------------------------
create function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- profiles (1:1 with auth.users)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  display_name text check (char_length(display_name) between 1 and 80),
  avatar_url text check (avatar_url is null or avatar_url ~ '^https://'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index profiles_email_idx on public.profiles (lower(email));

-- ---------------------------------------------------------------------------
-- organizations
-- ---------------------------------------------------------------------------
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 80),
  slug text not null unique check (slug ~ '^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$'),
  -- Single reporting currency per tenant (ISO 4217, lowercase as Stripe uses).
  currency text not null default 'usd' check (currency ~ '^[a-z]{3}$'),
  settings jsonb not null default '{}'::jsonb check (jsonb_typeof(settings) = 'object'),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, currency)
);

-- ---------------------------------------------------------------------------
-- organization_members
-- ---------------------------------------------------------------------------
create table public.organization_members (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.org_role not null default 'member',
  status public.org_member_status not null default 'active',
  joined_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (organization_id, user_id)
);
create index organization_members_user_idx on public.organization_members (user_id) where status = 'active';
create index organization_members_org_role_idx on public.organization_members (organization_id, role, status);

-- ---------------------------------------------------------------------------
-- membership_plans
-- ---------------------------------------------------------------------------
create table public.membership_plans (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  name text not null check (char_length(name) between 2 and 80),
  description text check (char_length(description) <= 500),
  amount_minor integer not null check (amount_minor >= 0 and amount_minor <= 10000000),
  currency text not null check (currency ~ '^[a-z]{3}$'),
  billing_interval public.billing_interval not null,
  -- Set only by trusted server code after verifying the Stripe price.
  stripe_price_id text unique check (stripe_price_id is null or stripe_price_id ~ '^price_[A-Za-z0-9]+$'),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, name),
  -- Plan currency must equal the tenant's reporting currency.
  foreign key (organization_id, currency) references public.organizations (id, currency) on delete cascade
);
create index membership_plans_org_active_idx on public.membership_plans (organization_id, active);

-- ---------------------------------------------------------------------------
-- memberships
-- ---------------------------------------------------------------------------
create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  user_id uuid not null,
  plan_id uuid,
  status public.membership_status not null default 'pending',
  source public.record_source not null default 'manual',
  start_at timestamptz,
  end_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  check (end_at is null or start_at is null or end_at >= start_at),
  foreign key (organization_id, user_id) references public.organization_members (organization_id, user_id) on delete cascade,
  foreign key (organization_id, plan_id) references public.membership_plans (organization_id, id)
);
-- One current (pending/active) membership per member; older rows stay as history.
create unique index memberships_one_current_idx
  on public.memberships (organization_id, user_id)
  where status in ('pending', 'active');
create index memberships_org_status_idx on public.memberships (organization_id, status);
create index memberships_user_idx on public.memberships (user_id);

-- ---------------------------------------------------------------------------
-- billing_customers: Stripe customer per (organization, user)
-- ---------------------------------------------------------------------------
create table public.billing_customers (
  organization_id uuid not null,
  user_id uuid not null,
  stripe_customer_id text not null unique check (stripe_customer_id ~ '^cus_[A-Za-z0-9]+$'),
  created_at timestamptz not null default now(),
  primary key (organization_id, user_id),
  foreign key (organization_id, user_id) references public.organization_members (organization_id, user_id) on delete cascade
);

-- ---------------------------------------------------------------------------
-- subscriptions (mirror of verified Stripe state)
-- ---------------------------------------------------------------------------
create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  user_id uuid not null,
  membership_id uuid,
  plan_id uuid,
  source public.record_source not null default 'stripe' check (source in ('stripe', 'seed')),
  stripe_customer_id text not null,
  stripe_subscription_id text not null unique,
  stripe_price_id text not null,
  status public.subscription_status not null,
  unit_amount_minor integer not null check (unit_amount_minor >= 0),
  currency text not null check (currency ~ '^[a-z]{3}$'),
  billing_interval public.billing_interval not null,
  quantity integer not null default 1 check (quantity > 0),
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  canceled_at timestamptz,
  -- Time the stored Stripe snapshot was fetched; older snapshots never overwrite newer ones.
  stripe_synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, user_id) references public.organization_members (organization_id, user_id) on delete cascade,
  foreign key (organization_id, membership_id) references public.memberships (organization_id, id),
  foreign key (organization_id, plan_id) references public.membership_plans (organization_id, id)
);
create index subscriptions_org_status_idx on public.subscriptions (organization_id, status);
create index subscriptions_member_idx on public.subscriptions (organization_id, user_id);
create index subscriptions_customer_idx on public.subscriptions (stripe_customer_id);

-- ---------------------------------------------------------------------------
-- invoices
-- ---------------------------------------------------------------------------
create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  user_id uuid not null,
  subscription_id uuid,
  source public.record_source not null default 'stripe' check (source in ('stripe', 'seed')),
  stripe_invoice_id text not null unique,
  number text,
  amount_due_minor integer not null check (amount_due_minor >= 0),
  amount_paid_minor integer not null check (amount_paid_minor >= 0),
  currency text not null check (currency ~ '^[a-z]{3}$'),
  status public.invoice_status not null,
  hosted_invoice_url text check (hosted_invoice_url is null or hosted_invoice_url ~ '^https://'),
  period_start timestamptz,
  period_end timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, user_id) references public.organization_members (organization_id, user_id) on delete cascade,
  foreign key (organization_id, subscription_id) references public.subscriptions (organization_id, id)
);
create index invoices_member_idx on public.invoices (organization_id, user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- payments
-- ---------------------------------------------------------------------------
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  user_id uuid not null,
  subscription_id uuid,
  invoice_id uuid,
  source public.record_source not null default 'stripe' check (source in ('stripe', 'seed')),
  stripe_payment_intent_id text unique,
  amount_minor integer not null check (amount_minor >= 0),
  currency text not null check (currency ~ '^[a-z]{3}$'),
  status public.payment_status not null,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  unique (invoice_id),
  foreign key (organization_id, user_id) references public.organization_members (organization_id, user_id) on delete cascade,
  foreign key (organization_id, subscription_id) references public.subscriptions (organization_id, id),
  foreign key (organization_id, invoice_id) references public.invoices (organization_id, id)
);
create index payments_org_paid_idx on public.payments (organization_id, paid_at desc);
create index payments_member_idx on public.payments (organization_id, user_id);

-- ---------------------------------------------------------------------------
-- announcements
-- ---------------------------------------------------------------------------
create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  title text not null check (char_length(title) between 3 and 140),
  body text not null check (char_length(body) between 1 and 10000),
  published_at timestamptz,
  author_id uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index announcements_org_published_idx on public.announcements (organization_id, published_at desc);

-- ---------------------------------------------------------------------------
-- invitations
-- ---------------------------------------------------------------------------
create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  email text not null check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  role public.org_role not null default 'member',
  -- SHA-256 hex of the random token; the raw token is never stored.
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  accepted_at timestamptz,
  accepted_by uuid references public.profiles (id) on delete set null,
  revoked_at timestamptz,
  invited_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index invitations_one_open_per_email_idx
  on public.invitations (organization_id, email)
  where accepted_at is null and revoked_at is null;
create index invitations_org_idx on public.invitations (organization_id, created_at desc);

-- ---------------------------------------------------------------------------
-- audit_logs (append-only; written only by trusted functions)
-- ---------------------------------------------------------------------------
create table public.audit_logs (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null check (action ~ '^[a-z_]+\.[a-z_]+$'),
  entity_type text not null,
  entity_id text,
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default now()
);
create index audit_logs_org_created_idx on public.audit_logs (organization_id, created_at desc);

create function private.prevent_audit_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'audit_logs is append-only' using errcode = '42501';
end;
$$;
create trigger audit_logs_append_only
  before update or delete on public.audit_logs
  for each row execute function private.prevent_audit_mutation();

-- ---------------------------------------------------------------------------
-- webhook_events (service role only)
-- ---------------------------------------------------------------------------
create table public.webhook_events (
  stripe_event_id text primary key check (stripe_event_id ~ '^evt_[A-Za-z0-9]+$'),
  event_type text not null,
  processing_status public.webhook_processing_status not null default 'processing',
  attempts integer not null default 1,
  error_summary text check (char_length(error_summary) <= 500),
  locked_at timestamptz,
  processed_at timestamptz,
  created_at timestamptz not null default now()
);
create index webhook_events_status_idx on public.webhook_events (processing_status, created_at);

-- ---------------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'profiles', 'organizations', 'organization_members', 'membership_plans', 'memberships',
    'subscriptions', 'invoices', 'payments', 'announcements'
  ] loop
    execute format(
      'create trigger set_updated_at before update on public.%I for each row execute function private.set_updated_at()',
      t
    );
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Profile provisioning from auth.users
-- ---------------------------------------------------------------------------
create function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, display_name)
  values (
    new.id,
    lower(coalesce(new.email, '')),
    nullif(left(trim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), 80), '')
  );
  return new;
end;
$$;

create function private.handle_user_email_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles set email = lower(coalesce(new.email, '')) where id = new.id;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function private.handle_user_email_change();

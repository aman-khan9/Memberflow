-- MemberFlow security: helper functions, RLS policies and privileges.
-- Principle: default deny. Clients get SELECT where a policy allows it and
-- write access only to a few explicitly granted, harmless columns. Every
-- privileged change goes through SECURITY DEFINER RPCs (next migration) that
-- validate auth.uid() and the caller's role.

-- Admin-only notes about a member live in their own table, because a column on
-- organization_members would be readable by the member through their own row.
create table public.member_notes (
  organization_id uuid not null,
  user_id uuid not null,
  notes text not null default '' check (char_length(notes) <= 2000),
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (organization_id, user_id),
  foreign key (organization_id, user_id) references public.organization_members (organization_id, user_id) on delete cascade
);

-- ---------------------------------------------------------------------------
-- Helper functions. SECURITY DEFINER so policies can consult
-- organization_members without recursive RLS evaluation. They only ever answer
-- questions about the *calling* user (auth.uid()), never an arbitrary user.
-- ---------------------------------------------------------------------------
create function private.has_org_role(p_org uuid, p_roles public.org_role[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organization_members m
    where m.organization_id = p_org
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and m.role = any (p_roles)
  );
$$;

create function private.is_org_member(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_org_role(p_org, array['owner', 'admin', 'member']::public.org_role[]);
$$;

create function private.is_org_staff(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_org_role(p_org, array['owner', 'admin']::public.org_role[]);
$$;

-- True when the caller is active staff in some organization the target user belongs to.
create function private.is_staff_for_user(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organization_members target
    join public.organization_members me
      on me.organization_id = target.organization_id
    where target.user_id = p_user
      and target.status <> 'removed'
      and me.user_id = (select auth.uid())
      and me.status = 'active'
      and me.role in ('owner', 'admin')
  );
$$;

revoke all on all functions in schema private from public;
grant usage on schema private to authenticated;
grant execute on function
  private.has_org_role(uuid, public.org_role[]),
  private.is_org_member(uuid),
  private.is_org_staff(uuid),
  private.is_staff_for_user(uuid)
to authenticated;

-- ---------------------------------------------------------------------------
-- Privileges: start from nothing.
-- ---------------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

-- Read access (rows further filtered by RLS)
grant select on
  public.profiles,
  public.organizations,
  public.organization_members,
  public.member_notes,
  public.membership_plans,
  public.memberships,
  public.billing_customers,
  public.subscriptions,
  public.invoices,
  public.payments,
  public.announcements,
  public.invitations,
  public.audit_logs
to authenticated;
-- webhook_events: no client access at all.

-- Narrow write access
grant update (display_name, avatar_url) on public.profiles to authenticated;
grant update (name, settings) on public.organizations to authenticated;
grant insert (organization_id, name, description, amount_minor, currency, billing_interval, active)
  on public.membership_plans to authenticated;
grant update (name, description, amount_minor, billing_interval, active)
  on public.membership_plans to authenticated;
grant insert (organization_id, title, body, published_at, author_id) on public.announcements to authenticated;
grant update (title, body, published_at) on public.announcements to authenticated;
grant delete on public.announcements to authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;
alter table public.member_notes enable row level security;
alter table public.membership_plans enable row level security;
alter table public.memberships enable row level security;
alter table public.billing_customers enable row level security;
alter table public.subscriptions enable row level security;
alter table public.invoices enable row level security;
alter table public.payments enable row level security;
alter table public.announcements enable row level security;
alter table public.invitations enable row level security;
alter table public.audit_logs enable row level security;
alter table public.webhook_events enable row level security;

-- profiles
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or private.is_staff_for_user(id));
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- organizations
create policy organizations_select on public.organizations for select to authenticated
  using (private.is_org_member(id));
create policy organizations_update_owner on public.organizations for update to authenticated
  using (private.has_org_role(id, array['owner']::public.org_role[]))
  with check (private.has_org_role(id, array['owner']::public.org_role[]));

-- organization_members: your own rows, or every row of a tenant you staff
create policy organization_members_select on public.organization_members for select to authenticated
  using (user_id = (select auth.uid()) or private.is_org_staff(organization_id));

-- member_notes: staff only
create policy member_notes_select on public.member_notes for select to authenticated
  using (private.is_org_staff(organization_id));

-- membership_plans: staff see all; members see active plans plus the plan they hold
create policy membership_plans_select on public.membership_plans for select to authenticated
  using (
    private.is_org_staff(organization_id)
    or (
      private.is_org_member(organization_id)
      and (
        active
        or exists (
          select 1 from public.memberships m
          where m.plan_id = membership_plans.id
            and m.user_id = (select auth.uid())
        )
      )
    )
  );
create policy membership_plans_insert on public.membership_plans for insert to authenticated
  with check (private.is_org_staff(organization_id));
create policy membership_plans_update on public.membership_plans for update to authenticated
  using (private.is_org_staff(organization_id))
  with check (private.is_org_staff(organization_id));

-- memberships / billing records: own rows, or staff of the tenant. Read-only for clients.
create policy memberships_select on public.memberships for select to authenticated
  using (user_id = (select auth.uid()) or private.is_org_staff(organization_id));
create policy billing_customers_select on public.billing_customers for select to authenticated
  using (user_id = (select auth.uid()));
create policy subscriptions_select on public.subscriptions for select to authenticated
  using (user_id = (select auth.uid()) or private.is_org_staff(organization_id));
create policy invoices_select on public.invoices for select to authenticated
  using (user_id = (select auth.uid()) or private.is_org_staff(organization_id));
create policy payments_select on public.payments for select to authenticated
  using (user_id = (select auth.uid()) or private.is_org_staff(organization_id));

-- announcements: staff manage; members read published ones
create policy announcements_select on public.announcements for select to authenticated
  using (
    private.is_org_staff(organization_id)
    or (private.is_org_member(organization_id) and published_at is not null and published_at <= now())
  );
create policy announcements_insert on public.announcements for insert to authenticated
  with check (private.is_org_staff(organization_id) and author_id = (select auth.uid()));
create policy announcements_update on public.announcements for update to authenticated
  using (private.is_org_staff(organization_id))
  with check (private.is_org_staff(organization_id));
create policy announcements_delete on public.announcements for delete to authenticated
  using (private.is_org_staff(organization_id));

-- invitations / audit: staff read only
create policy invitations_select on public.invitations for select to authenticated
  using (private.is_org_staff(organization_id));
create policy audit_logs_select on public.audit_logs for select to authenticated
  using (private.is_org_staff(organization_id));

-- webhook_events: RLS on, no policies => only service_role (BYPASSRLS) can touch it.

-- ---------------------------------------------------------------------------
-- Guard: a plan linked to a verified Stripe price cannot change its price terms.
-- ---------------------------------------------------------------------------
create function private.guard_linked_plan()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.stripe_price_id is not null
     and new.stripe_price_id is not distinct from old.stripe_price_id
     and (new.amount_minor <> old.amount_minor
          or new.currency <> old.currency
          or new.billing_interval <> old.billing_interval) then
    raise exception 'plan is linked to a Stripe price; unlink it before changing price terms'
      using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger membership_plans_guard_linked
  before update on public.membership_plans
  for each row execute function private.guard_linked_plan();

-- ---------------------------------------------------------------------------
-- Member directory view (security_invoker => underlying RLS applies)
-- ---------------------------------------------------------------------------
create view public.member_directory
with (security_invoker = true)
as
select
  om.organization_id,
  om.user_id,
  om.role,
  om.status as member_status,
  om.joined_at,
  p.email,
  p.display_name,
  n.notes,
  m.id as membership_id,
  m.status as membership_status,
  m.source as membership_source,
  m.start_at as membership_start_at,
  m.end_at as membership_end_at,
  mp.id as plan_id,
  mp.name as plan_name,
  mp.amount_minor as plan_amount_minor,
  mp.currency as plan_currency,
  mp.billing_interval as plan_interval,
  s.status as subscription_status,
  s.cancel_at_period_end,
  s.current_period_end
from public.organization_members om
join public.profiles p on p.id = om.user_id
left join public.member_notes n
  on n.organization_id = om.organization_id and n.user_id = om.user_id
left join public.memberships m
  on m.organization_id = om.organization_id and m.user_id = om.user_id
  and m.status in ('pending', 'active')
left join public.membership_plans mp
  on mp.organization_id = m.organization_id and mp.id = m.plan_id
left join lateral (
  select s.status, s.cancel_at_period_end, s.current_period_end
  from public.subscriptions s
  where s.organization_id = om.organization_id and s.user_id = om.user_id
  order by (s.status in ('active', 'trialing', 'past_due', 'unpaid', 'incomplete')) desc, s.created_at desc
  limit 1
) s on true
where om.status <> 'removed';

grant select on public.member_directory to authenticated;

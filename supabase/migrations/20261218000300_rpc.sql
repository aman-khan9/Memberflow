-- MemberFlow trusted operations (RPCs).
-- Every function: SECURITY DEFINER, empty search_path, fully-qualified names,
-- explicit auth.uid() check, role check against the database (never a
-- client-supplied role), execute granted to `authenticated` only.

-- ---------------------------------------------------------------------------
-- Internal helpers (not executable by clients)
-- ---------------------------------------------------------------------------
create function private.require_uid()
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '28000';
  end if;
  return v_uid;
end;
$$;

create function private.caller_role(p_org uuid)
returns public.org_role
language sql
stable
security definer
set search_path = ''
as $$
  select m.role
  from public.organization_members m
  where m.organization_id = p_org
    and m.user_id = (select auth.uid())
    and m.status = 'active';
$$;

create function private.write_audit(
  p_org uuid,
  p_action text,
  p_entity_type text,
  p_entity_id text,
  p_metadata jsonb default '{}'::jsonb
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.audit_logs (organization_id, actor_id, action, entity_type, entity_id, metadata)
  values (p_org, auth.uid(), p_action, p_entity_type, p_entity_id, coalesce(p_metadata, '{}'::jsonb));
$$;

-- Paid Stripe states that own a member's entitlement; manual edits must not override them.
create function private.has_governing_subscription(p_org uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.subscriptions s
    where s.organization_id = p_org
      and s.user_id = p_user
      and s.source = 'stripe'
      and s.status in ('active', 'trialing', 'past_due', 'unpaid', 'incomplete')
  );
$$;

-- Serialise owner-count checks per organisation.
create function private.lock_org_owners(p_org uuid)
returns integer
language sql
security definer
set search_path = ''
as $$
  select count(*)::integer from (
    select 1 from public.organization_members m
    where m.organization_id = p_org and m.role = 'owner' and m.status = 'active'
    for update
  ) owners;
$$;

-- ---------------------------------------------------------------------------
-- Organisations
-- ---------------------------------------------------------------------------
create function public.create_organization(p_name text, p_slug text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_uid();
  v_org uuid;
begin
  if (select count(*) from public.organization_members
      where user_id = v_uid and role = 'owner' and status = 'active') >= 5 then
    raise exception 'organization limit reached' using errcode = 'P0001';
  end if;

  insert into public.organizations (name, slug)
  values (trim(p_name), lower(trim(p_slug)))
  returning id into v_org;

  insert into public.organization_members (organization_id, user_id, role, status)
  values (v_org, v_uid, 'owner', 'active');

  perform private.write_audit(v_org, 'organization.created', 'organization', v_org::text,
    jsonb_build_object('name', trim(p_name)));
  return v_org;
end;
$$;

-- ---------------------------------------------------------------------------
-- Invitations
-- ---------------------------------------------------------------------------
create function public.create_invitation(
  p_org uuid,
  p_email text,
  p_role public.org_role,
  p_token_hash text,
  p_ttl_hours integer default 168
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_uid();
  v_caller public.org_role := private.caller_role(p_org);
  v_email text := lower(trim(p_email));
  v_id uuid;
begin
  if v_caller is null or v_caller = 'member' then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  -- Admins may only invite members; only owners may invite admins or owners.
  if v_caller = 'admin' and p_role <> 'member' then
    raise exception 'role exceeds your authority' using errcode = '42501';
  end if;
  if p_ttl_hours is null or p_ttl_hours < 1 or p_ttl_hours > 336 then
    raise exception 'invalid expiry' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.organization_members m
    join public.profiles p on p.id = m.user_id
    where m.organization_id = p_org and p.email = v_email and m.status <> 'removed'
  ) then
    raise exception 'already a member' using errcode = '23505';
  end if;

  -- Re-inviting replaces any open invitation for the same address.
  update public.invitations
     set revoked_at = now()
   where organization_id = p_org and email = v_email
     and accepted_at is null and revoked_at is null;

  insert into public.invitations (organization_id, email, role, token_hash, expires_at, invited_by)
  values (p_org, v_email, p_role, p_token_hash, now() + make_interval(hours => p_ttl_hours), v_uid)
  returning id into v_id;

  perform private.write_audit(p_org, 'invitation.created', 'invitation', v_id::text,
    jsonb_build_object('email', v_email, 'role', p_role));
  return v_id;
end;
$$;

create function public.revoke_invitation(p_invitation uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inv public.invitations;
  v_caller public.org_role;
begin
  perform private.require_uid();
  select * into v_inv from public.invitations where id = p_invitation for update;
  if not found then
    raise exception 'invitation not found' using errcode = 'P0002';
  end if;
  v_caller := private.caller_role(v_inv.organization_id);
  if v_caller is null or v_caller = 'member' or (v_caller = 'admin' and v_inv.role <> 'member') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if v_inv.accepted_at is not null or v_inv.revoked_at is not null then
    raise exception 'invitation is no longer open' using errcode = 'P0001';
  end if;
  update public.invitations set revoked_at = now() where id = p_invitation;
  perform private.write_audit(v_inv.organization_id, 'invitation.revoked', 'invitation', p_invitation::text,
    jsonb_build_object('email', v_inv.email));
end;
$$;

create function public.accept_invitation(p_token text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_uid();
  v_email text;
  v_inv public.invitations;
  v_inviter_role public.org_role;
  v_existing public.organization_members;
begin
  if p_token is null or char_length(p_token) < 32 or char_length(p_token) > 128 then
    raise exception 'invalid invitation' using errcode = 'P0002';
  end if;

  select lower(u.email) into v_email
  from auth.users u
  where u.id = v_uid and u.email_confirmed_at is not null;
  if v_email is null then
    raise exception 'verify your email address before accepting invitations' using errcode = '42501';
  end if;

  select * into v_inv
  from public.invitations
  where token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
  for update;

  if not found then
    raise exception 'invalid invitation' using errcode = 'P0002';
  elsif v_inv.accepted_at is not null then
    raise exception 'invitation already used' using errcode = 'P0001';
  elsif v_inv.revoked_at is not null then
    raise exception 'invitation revoked' using errcode = 'P0001';
  elsif v_inv.expires_at <= now() then
    raise exception 'invitation expired' using errcode = 'P0001';
  elsif v_inv.email <> v_email then
    raise exception 'invitation was issued to a different email address' using errcode = '42501';
  end if;

  -- The inviter must still hold enough authority for the role being granted.
  select m.role into v_inviter_role
  from public.organization_members m
  where m.organization_id = v_inv.organization_id
    and m.user_id = v_inv.invited_by
    and m.status = 'active';
  if v_inviter_role is null
     or v_inviter_role = 'member'
     or (v_inviter_role = 'admin' and v_inv.role <> 'member') then
    raise exception 'invitation is no longer valid' using errcode = '42501';
  end if;

  select * into v_existing
  from public.organization_members
  where organization_id = v_inv.organization_id and user_id = v_uid
  for update;

  if found then
    if v_existing.status = 'active' then
      raise exception 'already a member' using errcode = '23505';
    elsif v_existing.status = 'suspended' then
      raise exception 'your membership is suspended; contact the organization' using errcode = '42501';
    end if;
    update public.organization_members
       set role = v_inv.role, status = 'active', joined_at = now()
     where organization_id = v_inv.organization_id and user_id = v_uid;
  else
    insert into public.organization_members (organization_id, user_id, role, status)
    values (v_inv.organization_id, v_uid, v_inv.role, 'active');
  end if;

  update public.invitations
     set accepted_at = now(), accepted_by = v_uid
   where id = v_inv.id;

  perform private.write_audit(v_inv.organization_id, 'invitation.accepted', 'invitation', v_inv.id::text,
    jsonb_build_object('role', v_inv.role));
  return v_inv.organization_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Member administration
-- ---------------------------------------------------------------------------
create function public.change_member_role(p_org uuid, p_user uuid, p_role public.org_role)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_uid();
  v_target public.organization_members;
  v_owners integer;
begin
  if private.caller_role(p_org) is distinct from 'owner' then
    raise exception 'only owners can change roles' using errcode = '42501';
  end if;
  v_owners := private.lock_org_owners(p_org);

  select * into v_target from public.organization_members
  where organization_id = p_org and user_id = p_user and status <> 'removed'
  for update;
  if not found then
    raise exception 'member not found' using errcode = 'P0002';
  end if;
  if v_target.role = p_role then
    return;
  end if;
  if v_target.role = 'owner' and v_target.status = 'active' and v_owners <= 1 then
    raise exception 'an organization must keep at least one owner' using errcode = 'P0001';
  end if;

  update public.organization_members set role = p_role
  where organization_id = p_org and user_id = p_user;

  perform private.write_audit(p_org, 'member.role_changed', 'member', p_user::text,
    jsonb_build_object('from', v_target.role, 'to', p_role, 'self', p_user = v_uid));
end;
$$;

create function public.set_member_status(p_org uuid, p_user uuid, p_status public.org_member_status)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_uid();
  v_caller public.org_role := private.caller_role(p_org);
  v_target public.organization_members;
  v_owners integer;
begin
  if p_status not in ('active', 'suspended') then
    raise exception 'use remove_member to remove members' using errcode = '22023';
  end if;
  if v_caller is null or v_caller = 'member' then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_user = v_uid then
    raise exception 'you cannot change your own status' using errcode = '42501';
  end if;
  v_owners := private.lock_org_owners(p_org);

  select * into v_target from public.organization_members
  where organization_id = p_org and user_id = p_user and status <> 'removed'
  for update;
  if not found then
    raise exception 'member not found' using errcode = 'P0002';
  end if;
  if v_caller = 'admin' and v_target.role <> 'member' then
    raise exception 'administrators can only manage members' using errcode = '42501';
  end if;
  if v_target.role = 'owner' and p_status = 'suspended' and v_target.status = 'active' and v_owners <= 1 then
    raise exception 'an organization must keep at least one owner' using errcode = 'P0001';
  end if;

  update public.organization_members set status = p_status
  where organization_id = p_org and user_id = p_user;

  perform private.write_audit(p_org, 'member.status_changed', 'member', p_user::text,
    jsonb_build_object('from', v_target.status, 'to', p_status));
end;
$$;

create function public.remove_member(p_org uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_uid();
  v_caller public.org_role := private.caller_role(p_org);
  v_target public.organization_members;
  v_owners integer;
begin
  if v_caller is null then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  v_owners := private.lock_org_owners(p_org);

  select * into v_target from public.organization_members
  where organization_id = p_org and user_id = p_user and status <> 'removed'
  for update;
  if not found then
    raise exception 'member not found' using errcode = 'P0002';
  end if;

  -- Anyone may leave; owners remove anyone; admins remove members only.
  if p_user <> v_uid then
    if v_caller = 'member' or (v_caller = 'admin' and v_target.role <> 'member') then
      raise exception 'not allowed' using errcode = '42501';
    end if;
  end if;
  if v_target.role = 'owner' and v_target.status = 'active' and v_owners <= 1 then
    raise exception 'an organization must keep at least one owner' using errcode = 'P0001';
  end if;
  if private.has_governing_subscription(p_org, p_user) then
    raise exception 'member has an active paid subscription; cancel it first' using errcode = 'P0001';
  end if;

  update public.memberships
     set status = 'inactive', end_at = coalesce(end_at, now())
   where organization_id = p_org and user_id = p_user and status in ('pending', 'active');

  update public.organization_members set status = 'removed'
  where organization_id = p_org and user_id = p_user;

  perform private.write_audit(p_org, 'member.removed', 'member', p_user::text,
    jsonb_build_object('role', v_target.role, 'self', p_user = v_uid));
end;
$$;

create function public.update_member_notes(p_org uuid, p_user uuid, p_notes text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_uid();
begin
  if not private.is_org_staff(p_org) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if not exists (select 1 from public.organization_members
                 where organization_id = p_org and user_id = p_user and status <> 'removed') then
    raise exception 'member not found' using errcode = 'P0002';
  end if;
  insert into public.member_notes (organization_id, user_id, notes, updated_by, updated_at)
  values (p_org, p_user, coalesce(p_notes, ''), v_uid, now())
  on conflict (organization_id, user_id)
  do update set notes = excluded.notes, updated_by = excluded.updated_by, updated_at = now();
  perform private.write_audit(p_org, 'member.notes_updated', 'member', p_user::text, '{}'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------------
-- Manual memberships (non-paid). Paid entitlements are owned by Stripe sync.
-- ---------------------------------------------------------------------------
create function public.assign_membership(
  p_org uuid,
  p_user uuid,
  p_plan uuid,
  p_end_at timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform private.require_uid();
  if not private.is_org_staff(p_org) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if not exists (select 1 from public.organization_members
                 where organization_id = p_org and user_id = p_user and status = 'active') then
    raise exception 'member not found or not active' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.membership_plans
                 where organization_id = p_org and id = p_plan and active) then
    raise exception 'plan not found or inactive' using errcode = 'P0002';
  end if;
  if p_end_at is not null and p_end_at <= now() then
    raise exception 'end date must be in the future' using errcode = '22023';
  end if;
  if private.has_governing_subscription(p_org, p_user) then
    raise exception 'membership is managed by a paid subscription' using errcode = 'P0001';
  end if;

  update public.memberships
     set status = 'inactive', end_at = now()
   where organization_id = p_org and user_id = p_user and status in ('pending', 'active');

  insert into public.memberships (organization_id, user_id, plan_id, status, source, start_at, end_at)
  values (p_org, p_user, p_plan, 'active', 'manual', now(), p_end_at)
  returning id into v_id;

  perform private.write_audit(p_org, 'membership.assigned', 'membership', v_id::text,
    jsonb_build_object('user_id', p_user, 'plan_id', p_plan));
  return v_id;
end;
$$;

create function public.set_membership_status(p_membership uuid, p_status public.membership_status)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_m public.memberships;
begin
  perform private.require_uid();
  if p_status not in ('active', 'inactive') then
    raise exception 'status must be active or inactive' using errcode = '22023';
  end if;
  select * into v_m from public.memberships where id = p_membership for update;
  if not found or not private.is_org_staff(v_m.organization_id) then
    -- Same error for "missing" and "forbidden" to avoid leaking existence.
    raise exception 'membership not found' using errcode = 'P0002';
  end if;
  if v_m.source = 'stripe' or private.has_governing_subscription(v_m.organization_id, v_m.user_id) then
    raise exception 'membership is managed by a paid subscription' using errcode = 'P0001';
  end if;
  if v_m.status = p_status then
    return;
  end if;
  if p_status = 'active' and v_m.status = 'expired' then
    raise exception 'expired memberships cannot be reactivated; assign a plan instead' using errcode = 'P0001';
  end if;

  update public.memberships
     set status = p_status,
         end_at = case when p_status = 'inactive' then now() else null end,
         start_at = coalesce(start_at, now())
   where id = p_membership;

  perform private.write_audit(v_m.organization_id, 'membership.status_changed', 'membership', p_membership::text,
    jsonb_build_object('from', v_m.status, 'to', p_status));
end;
$$;

-- ---------------------------------------------------------------------------
-- Audit triggers for direct (RLS-governed) writes
-- ---------------------------------------------------------------------------
create function private.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row record;
  v_entity text := tg_argv[0];
  v_verb text := case tg_op when 'INSERT' then 'created' when 'UPDATE' then 'updated' else 'deleted' end;
  v_meta jsonb;
  v_org uuid;
begin
  if tg_op = 'DELETE' then
    v_row := old;
  else
    v_row := new;
  end if;

  if tg_table_name = 'organizations' then
    v_org := v_row.id;
    v_meta := jsonb_build_object('name', v_row.name);
  elsif tg_table_name = 'announcements' then
    v_org := v_row.organization_id;
    v_meta := jsonb_build_object('title', v_row.title, 'published', v_row.published_at is not null);
  elsif tg_table_name = 'membership_plans' then
    v_org := v_row.organization_id;
    v_meta := jsonb_build_object('name', v_row.name, 'amount_minor', v_row.amount_minor,
                                 'interval', v_row.billing_interval, 'active', v_row.active,
                                 'stripe_linked', v_row.stripe_price_id is not null);
  else
    return v_row;
  end if;

  perform private.write_audit(v_org, v_entity || '.' || v_verb, v_entity, v_row.id::text, v_meta);
  return v_row;
end;
$$;

create trigger organizations_audit after update on public.organizations
  for each row execute function private.audit_row_change('organization');
create trigger announcements_audit after insert or update or delete on public.announcements
  for each row execute function private.audit_row_change('announcement');
create trigger membership_plans_audit after insert or update on public.membership_plans
  for each row execute function private.audit_row_change('plan');

-- ---------------------------------------------------------------------------
-- Execute privileges
-- ---------------------------------------------------------------------------
revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function
  private.has_org_role(uuid, public.org_role[]),
  private.is_org_member(uuid),
  private.is_org_staff(uuid),
  private.is_staff_for_user(uuid)
to authenticated;

revoke all on function
  public.create_organization(text, text),
  public.create_invitation(uuid, text, public.org_role, text, integer),
  public.revoke_invitation(uuid),
  public.accept_invitation(text),
  public.change_member_role(uuid, uuid, public.org_role),
  public.set_member_status(uuid, uuid, public.org_member_status),
  public.remove_member(uuid, uuid),
  public.update_member_notes(uuid, uuid, text),
  public.assign_membership(uuid, uuid, uuid, timestamptz),
  public.set_membership_status(uuid, public.membership_status)
from public, anon;

grant execute on function
  public.create_organization(text, text),
  public.create_invitation(uuid, text, public.org_role, text, integer),
  public.revoke_invitation(uuid),
  public.accept_invitation(text),
  public.change_member_role(uuid, uuid, public.org_role),
  public.set_member_status(uuid, uuid, public.org_member_status),
  public.remove_member(uuid, uuid),
  public.update_member_notes(uuid, uuid, text),
  public.assign_membership(uuid, uuid, uuid, timestamptz),
  public.set_membership_status(uuid, public.membership_status)
to authenticated;

-- Safe reset for the public demo tenant.
--
-- audit_logs is append-only, which also blocks the cascade when an
-- organization is deleted, and the audit triggers would try to log the
-- cascaded deletes of a tenant that is disappearing. A service-role-only
-- function may purge a tenant ONLY when it is flagged is_demo. It records the
-- purge in a private table that no client role can read or write, and the
-- triggers honour that record. (A session GUC was rejected because any
-- session can set custom GUCs.)

create table private.demo_purges (
  organization_id uuid primary key
);
revoke all on private.demo_purges from public, anon, authenticated, service_role;

-- SECURITY DEFINER so the private lookup works whatever role triggers it.
create or replace function private.prevent_audit_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE'
     and exists (select 1 from private.demo_purges where organization_id = old.organization_id) then
    return old;
  end if;
  raise exception 'audit_logs is append-only' using errcode = '42501';
end;
$$;

create or replace function private.audit_row_change()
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

  -- Don't log the cascade of a demo tenant that is being purged.
  if exists (select 1 from private.demo_purges where organization_id = v_org) then
    return v_row;
  end if;

  perform private.write_audit(v_org, v_entity || '.' || v_verb, v_entity, v_row.id::text, v_meta);
  return v_row;
end;
$$;

create function public.reset_demo_organization(p_org uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.organizations where id = p_org and is_demo) then
    raise exception 'only demo organizations can be reset' using errcode = '42501';
  end if;
  insert into private.demo_purges (organization_id) values (p_org);
  delete from public.audit_logs where organization_id = p_org;
  delete from public.organizations where id = p_org;
  delete from private.demo_purges where organization_id = p_org;
end;
$$;

revoke all on function public.reset_demo_organization(uuid) from public, anon, authenticated;
grant execute on function public.reset_demo_organization(uuid) to service_role;

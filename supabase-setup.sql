-- Family Command Center: fresh Supabase project setup.
-- Run once in SQL Editor before editing config.js. No sample personal data inserted.
begin;

create table public.family_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 100),
  invite_code text not null unique default replace(gen_random_uuid()::text, '-', ''),
  created_at timestamptz not null default now()
);

create table public.family_memberships (
  group_id uuid not null references public.family_groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 80),
  role text not null default 'member' check (role in ('admin','member')),
  primary key (group_id, user_id)
);

-- Independent records avoid overwriting the entire family state when two people vote.
-- A gift/childcare reservation has one deterministic ID per item, making claims atomic.
create table public.family_records (
  group_id uuid not null references public.family_groups(id) on delete cascade,
  id text not null check (length(id) between 1 and 300),
  type text not null check (type in ('event','datevote','activity','activityvote','rsvp','care','careclaim','gift','giftclaim')),
  owner_id uuid not null references auth.users(id) on delete cascade,
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 20000),
  created_at timestamptz not null default now(),
  primary key (group_id, id),
  -- One vote or reservation per person/item, as appropriate.
  constraint fcc_canonical_id check (
    case type
      when 'datevote' then data ? 'event' and data ? 'date' and data ? 'value' and id = 'datevote:'||(data->>'event')||':'||(data->>'date')||':'||owner_id::text and data->>'value' in ('yes','maybe','no')
      when 'activityvote' then data ? 'ref' and data ? 'value' and id = 'activityvote:'||(data->>'ref')||':'||owner_id::text and data->>'value' in ('yes','maybe','no')
      when 'rsvp' then data ? 'ref' and data ? 'value' and id = 'rsvp:'||(data->>'ref')||':'||owner_id::text and data->>'value' in ('yes','maybe','no')
      when 'careclaim' then data ? 'ref' and id = 'careclaim:'||(data->>'ref')
      when 'giftclaim' then data ? 'ref' and data ? 'status' and id = 'giftclaim:'||(data->>'ref') and data->>'status' in ('reserved','purchased')
      else id not like '%:%'
    end is true
  )
);

create index family_memberships_user_idx on public.family_memberships(user_id);
create index family_records_type_idx on public.family_records(group_id,type);

-- SECURITY DEFINER helpers avoid recursive RLS lookups. All object names are qualified.
create function public.fcc_member(p_group uuid)
returns boolean language sql stable security definer set search_path = ''
as $$select exists(select 1 from public.family_memberships m where m.group_id=p_group and m.user_id=auth.uid())$$;
create function public.fcc_admin(p_group uuid)
returns boolean language sql stable security definer set search_path = ''
as $$select exists(select 1 from public.family_memberships m where m.group_id=p_group and m.user_id=auth.uid() and m.role='admin')$$;

create function public.fcc_create_family(p_name text,p_person text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_group uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  insert into public.family_groups(name) values(btrim(p_name)) returning id into v_group;
  insert into public.family_memberships(group_id,user_id,name,role)
    values(v_group,auth.uid(),btrim(p_person),'admin');
  return v_group;
end $$;

create function public.fcc_join_family(p_code text,p_person text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_group uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select id into v_group from public.family_groups where invite_code=lower(btrim(p_code));
  if v_group is null then raise exception 'Invalid invite code'; end if;
  insert into public.family_memberships(group_id,user_id,name)
    values(v_group,auth.uid(),btrim(p_person)) on conflict(group_id,user_id) do nothing;
  return v_group;
end $$;

create function public.fcc_rotate_invite(p_group uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.fcc_admin(p_group) then raise exception 'Only a family admin can rotate its invite code'; end if;
  update public.family_groups set invite_code=replace(gen_random_uuid()::text,'-','') where id=p_group;
end $$;

-- Explicit grants: no anonymous access. Users only see groups they joined.
revoke all on public.family_groups,public.family_memberships,public.family_records from public, anon, authenticated;
grant select on public.family_groups,public.family_memberships to authenticated;
grant update(name) on public.family_memberships to authenticated;
grant select,insert,delete on public.family_records to authenticated;
grant update(data) on public.family_records to authenticated;

revoke all on function public.fcc_member(uuid), public.fcc_admin(uuid), public.fcc_create_family(text,text), public.fcc_join_family(text,text), public.fcc_rotate_invite(uuid) from public, anon, authenticated;
grant execute on function public.fcc_member(uuid), public.fcc_admin(uuid), public.fcc_create_family(text,text), public.fcc_join_family(text,text), public.fcc_rotate_invite(uuid) to authenticated;

alter table public.family_groups enable row level security;
alter table public.family_memberships enable row level security;
alter table public.family_records enable row level security;

create policy fcc_group_read on public.family_groups for select to authenticated using (public.fcc_member(id));
create policy fcc_members_read on public.family_memberships for select to authenticated using (public.fcc_member(group_id));
create policy fcc_members_name on public.family_memberships for update to authenticated
  using (user_id=auth.uid()) with check (user_id=auth.uid());
create policy fcc_records_read on public.family_records for select to authenticated using (public.fcc_member(group_id));
create policy fcc_records_insert on public.family_records for insert to authenticated with check (public.fcc_member(group_id) and owner_id=auth.uid());
-- Admins may edit event details and manage claims, but cannot change other people's votes.
create policy fcc_records_update on public.family_records for update to authenticated
  using (public.fcc_member(group_id) and (owner_id=auth.uid() or (public.fcc_admin(group_id) and type not in ('datevote','activityvote','rsvp'))))
  with check (public.fcc_member(group_id) and (owner_id=auth.uid() or (public.fcc_admin(group_id) and type not in ('datevote','activityvote','rsvp'))));
create policy fcc_records_delete on public.family_records for delete to authenticated
  using (public.fcc_member(group_id) and (owner_id=auth.uid() or (public.fcc_admin(group_id) and type not in ('datevote','activityvote','rsvp'))));

-- Cleanup dependent rows when an item is deleted, including votes and claims.
-- This operation is triggered only after the caller has successfully deleted the parent.
create function public.fcc_cleanup_records()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if old.type = 'event' then
    delete from public.family_records where group_id=old.group_id and
      ((type in ('datevote','activity') and data->>'event'=old.id) or (type='rsvp' and data->>'ref'=old.id));
  elsif old.type = 'activity' then
    delete from public.family_records where group_id=old.group_id and type='activityvote' and data->>'ref'=old.id;
  elsif old.type = 'gift' then
    delete from public.family_records where group_id=old.group_id and type='giftclaim' and data->>'ref'=old.id;
  elsif old.type = 'care' then
    delete from public.family_records where group_id=old.group_id and type='careclaim' and data->>'ref'=old.id;
  end if;
  return old;
end $$;
revoke all on function public.fcc_cleanup_records() from public, anon, authenticated;
create trigger fcc_cleanup after delete on public.family_records for each row execute function public.fcc_cleanup_records();

commit;

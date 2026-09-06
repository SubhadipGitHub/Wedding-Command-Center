-- Events as the unit of sharing, and per-member permissions
-- ------------------------------------------------------------------
-- Until now the deck was single-tenant: one wedding, and anyone on the
-- `family_members` allowlist could read and write all of it. This migration
-- turns it into something several couples can use side by side, and gives the
-- owner of a wedding control over who else gets in and what they may do.
--
-- The shape:
--
--   events            one wedding / celebration. Created by a user, who
--                     becomes its owner.
--   event_members     which users can reach that event, and with what role.
--   event_invitations someone invited by email who hasn't signed up yet; the
--                     membership is created the moment they first sign in.
--
-- Every piece of wedding data (guests, vendors, hotels, bookings, room
-- assignments, parties, ceremonies, invite templates) carries the id of the
-- event it belongs to, and Row Level Security answers one question per row:
-- is the caller a member of that event, and does their role allow this?
--
--   owner    everything, plus deleting the event and handing it over
--   admin    everything except deleting the event; can invite and set roles
--   editor   create / update / delete the wedding data; cannot manage people
--   viewer   read only
--
-- Naming note: `timeline_events.event_id` is already taken — it is that
-- table's own slug primary key ('sangeet', 'haldi', …). Ceremonies therefore
-- point at their event through `owner_event_id`. Every other table uses
-- `event_id`.

begin;

-- ------------------------------------------------------------------
-- 1. The event, its members, and invitations for people without accounts
-- ------------------------------------------------------------------

create table if not exists public.events (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  slug         text unique,
  wedding_date date,
  location     text,
  created_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table if not exists public.event_members (
  event_id   uuid not null references public.events (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  role       text not null check (role in ('owner', 'admin', 'editor', 'viewer')),
  invited_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

create index if not exists event_members_user_idx on public.event_members (user_id);

-- Exactly one owner per event: handing an event over is a demote-then-promote
-- pair, done inside transfer_event_ownership() so the index is never tripped.
create unique index if not exists event_members_one_owner
  on public.event_members (event_id)
  where role = 'owner';

create table if not exists public.event_invitations (
  id          uuid primary key default gen_random_uuid(),
  event_id    uuid not null references public.events (id) on delete cascade,
  email       text not null,
  role        text not null default 'viewer' check (role in ('admin', 'editor', 'viewer')),
  invited_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  accepted_at timestamptz,
  accepted_by uuid references auth.users (id) on delete set null
);

-- One outstanding invitation per email per event; re-inviting updates the role.
create unique index if not exists event_invitations_pending_key
  on public.event_invitations (event_id, lower(email))
  where accepted_at is null;

create index if not exists event_invitations_email_idx
  on public.event_invitations (lower(email))
  where accepted_at is null;

-- ------------------------------------------------------------------
-- 2. The four questions every policy asks
-- ------------------------------------------------------------------
-- SECURITY DEFINER so a policy on event_members can consult event_members
-- without re-entering its own policy.

create or replace function public.event_role(p_event uuid)
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select m.role
  from public.event_members m
  where m.event_id = p_event
    and m.user_id = auth.uid();
$$;

create or replace function public.can_read_event(p_event uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.event_role(p_event) is not null;
$$;

create or replace function public.can_write_event(p_event uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.event_role(p_event) in ('owner', 'admin', 'editor');
$$;

create or replace function public.can_admin_event(p_event uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.event_role(p_event) in ('owner', 'admin');
$$;

create or replace function public.is_event_owner(p_event uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.event_role(p_event) = 'owner';
$$;

grant execute on function public.event_role(uuid)      to authenticated;
grant execute on function public.can_read_event(uuid)  to authenticated;
grant execute on function public.can_write_event(uuid) to authenticated;
grant execute on function public.can_admin_event(uuid) to authenticated;
grant execute on function public.is_event_owner(uuid)  to authenticated;

-- ------------------------------------------------------------------
-- 3. Tag every existing table with the event it belongs to
-- ------------------------------------------------------------------

alter table public.hotels            add column if not exists event_id uuid references public.events (id) on delete cascade;
alter table public.vendors           add column if not exists event_id uuid references public.events (id) on delete cascade;
alter table public.guests            add column if not exists event_id uuid references public.events (id) on delete cascade;
alter table public.parties           add column if not exists event_id uuid references public.events (id) on delete cascade;
alter table public.room_bookings     add column if not exists event_id uuid references public.events (id) on delete cascade;
alter table public.room_assignments  add column if not exists event_id uuid references public.events (id) on delete cascade;
alter table public.timeline_events   add column if not exists owner_event_id uuid references public.events (id) on delete cascade;

do $$
begin
  if to_regclass('public.message_templates') is not null then
    alter table public.message_templates
      add column if not exists event_id uuid references public.events (id) on delete cascade;
  end if;
end $$;

-- ------------------------------------------------------------------
-- 4. Move the wedding that is already in here into an event of its own
-- ------------------------------------------------------------------
-- Owner: the earliest account on the family allowlist that has actually signed
-- in, or failing that the earliest account in the project. Everyone else who
-- could reach the data before keeps reaching it, as an admin — nobody loses
-- access on the day this runs.

do $$
declare
  v_event uuid;
  v_owner uuid;
  v_date  date;
  v_has_allowlist boolean;
begin
  -- Already migrated? Then there is nothing to backfill.
  select id into v_event from public.events where slug = 'dutta-wedding';
  if v_event is not null then
    return;
  end if;

  -- Nothing to move: a brand new project starts empty and users create their
  -- own event from the app.
  if not exists (select 1 from public.guests)
     and not exists (select 1 from public.vendors)
     and not exists (select 1 from public.room_bookings) then
    return;
  end if;

  select exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'family_members' and column_name = 'email'
  ) into v_has_allowlist;

  if v_has_allowlist then
    execute $q$
      select u.id
      from auth.users u
      join public.family_members f on lower(f.email) = lower(u.email)
      order by u.created_at
      limit 1
    $q$ into v_owner;
  end if;

  if v_owner is null then
    select id into v_owner from auth.users order by created_at limit 1;
  end if;

  -- No accounts at all, but data to move: an event with no owner would be
  -- unreachable and the data would vanish behind the new policies. Better to
  -- stop and say so than to hide a wedding nobody can open.
  if v_owner is null then
    raise exception 'There is wedding data here but no accounts to own it. Sign in to the app once, then run this migration again.';
  end if;

  select min(event_date) into v_date from public.timeline_events where event_date is not null;

  insert into public.events (name, slug, wedding_date, created_by)
  values ('Dutta Wedding', 'dutta-wedding', v_date, v_owner)
  returning id into v_event;

  insert into public.event_members (event_id, user_id, role)
  values (v_event, v_owner, 'owner')
  on conflict do nothing;

  -- Everyone who had access before keeps it, as an admin.
  if v_has_allowlist then
    execute format($q$
      insert into public.event_members (event_id, user_id, role)
      select %L::uuid, u.id, 'admin'
      from auth.users u
      join public.family_members f on lower(f.email) = lower(u.email)
      where u.id is distinct from %L::uuid
      on conflict do nothing
    $q$, v_event, v_owner);
  else
    execute format($q$
      insert into public.event_members (event_id, user_id, role)
      select %L::uuid, u.id, 'admin'
      from auth.users u
      where u.id is distinct from %L::uuid
      on conflict do nothing
    $q$, v_event, v_owner);
  end if;

  update public.hotels           set event_id = v_event where event_id is null;
  update public.vendors          set event_id = v_event where event_id is null;
  update public.guests           set event_id = v_event where event_id is null;
  update public.parties          set event_id = v_event where event_id is null;
  update public.room_bookings    set event_id = v_event where event_id is null;
  update public.room_assignments set event_id = v_event where event_id is null;
  update public.timeline_events  set owner_event_id = v_event where owner_event_id is null;

  if to_regclass('public.message_templates') is not null then
    execute format('update public.message_templates set event_id = %L::uuid where event_id is null', v_event);
  end if;
end $$;

-- Orphans would be invisible to everyone, so anything still untagged is
-- dropped rather than left stranded. On a fresh project every table is empty
-- and these delete nothing.
delete from public.room_assignments where event_id is null;
delete from public.room_bookings    where event_id is null;
delete from public.parties          where event_id is null;
delete from public.guests           where event_id is null;
delete from public.vendors          where event_id is null;
delete from public.hotels           where event_id is null;
delete from public.timeline_events  where owner_event_id is null;

do $$
begin
  if to_regclass('public.message_templates') is not null then
    delete from public.message_templates where event_id is null;
    alter table public.message_templates alter column event_id set not null;
  end if;
end $$;

alter table public.hotels           alter column event_id set not null;
alter table public.vendors          alter column event_id set not null;
alter table public.guests           alter column event_id set not null;
alter table public.parties          alter column event_id set not null;
alter table public.room_bookings    alter column event_id set not null;
alter table public.room_assignments alter column event_id set not null;
alter table public.timeline_events  alter column owner_event_id set not null;

create index if not exists hotels_event_idx           on public.hotels (event_id);
create index if not exists vendors_event_idx          on public.vendors (event_id);
create index if not exists guests_event_idx           on public.guests (event_id);
create index if not exists parties_event_idx          on public.parties (event_id);
create index if not exists room_bookings_event_idx    on public.room_bookings (event_id);
create index if not exists room_assignments_event_idx on public.room_assignments (event_id);
create index if not exists timeline_events_event_idx  on public.timeline_events (owner_event_id);

-- Guest ids were hand-rolled ('g001', 'g002') from whatever the app had
-- loaded, which was safe while there was one wedding and stops being safe with
-- several. New guests get a generated id instead; the existing ones keep
-- theirs, and nothing displays an id.
alter table public.guests alter column id set default gen_random_uuid()::text;

-- A ceremony slug is this table's primary key and so is unique across every
-- wedding, not just within one. Two weddings cannot both own 'sangeet'; the
-- app appends a suffix when a slug is taken. It stays that way because
-- guests.events_invited stores these slugs directly.

-- ------------------------------------------------------------------
-- 5. Keep the tag honest
-- ------------------------------------------------------------------
-- A room assignment inherits the event of the booking it is against, so the
-- app never has to remember to send it, and can never send the wrong one.

create or replace function public.room_assignments_set_event()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_event uuid;
begin
  select b.event_id into v_event from public.room_bookings b where b.id = new.room_booking_id;
  if v_event is null then
    raise exception 'That room booking does not exist';
  end if;
  new.event_id := v_event;
  return new;
end;
$$;

drop trigger if exists room_assignments_event_trg on public.room_assignments;
create trigger room_assignments_event_trg
  before insert or update of room_booking_id on public.room_assignments
  for each row execute function public.room_assignments_set_event();

-- A ceremony can only hang under an umbrella event of the same wedding.
create or replace function public.timeline_events_check_parent()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_parent_event uuid;
begin
  if new.parent_event_id is null then
    return new;
  end if;
  select t.owner_event_id into v_parent_event
  from public.timeline_events t
  where t.event_id = new.parent_event_id;
  if v_parent_event is distinct from new.owner_event_id then
    raise exception 'A ceremony can only sit under an event belonging to the same wedding';
  end if;
  return new;
end;
$$;

drop trigger if exists timeline_events_parent_trg on public.timeline_events;
create trigger timeline_events_parent_trg
  before insert or update of parent_event_id, owner_event_id on public.timeline_events
  for each row execute function public.timeline_events_check_parent();

-- ------------------------------------------------------------------
-- 6. Row Level Security: one gate per table, four verbs
-- ------------------------------------------------------------------
-- The old policies gated on `is_family_member()` — one global allowlist for
-- one wedding. They are replaced wholesale, so anything left over from an
-- earlier round is dropped first by name.

do $$
declare
  t text;
  p record;
begin
  foreach t in array array[
    'hotels', 'vendors', 'guests', 'parties', 'room_bookings',
    'room_assignments', 'timeline_events', 'message_templates'
  ] loop
    if to_regclass('public.' || t) is null then
      continue;
    end if;
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- The wedding data. `event_id` on every table except ceremonies, which use
-- `owner_event_id` (their `event_id` is the slug).
do $$
declare
  t text;
  col text;
begin
  foreach t in array array[
    'hotels', 'vendors', 'guests', 'parties', 'room_bookings',
    'room_assignments', 'timeline_events', 'message_templates'
  ] loop
    if to_regclass('public.' || t) is null then
      continue;
    end if;
    col := case when t = 'timeline_events' then 'owner_event_id' else 'event_id' end;

    execute format(
      'create policy %I on public.%I for select to authenticated using (public.can_read_event(%I))',
      t || '_read', t, col);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (public.can_write_event(%I))',
      t || '_insert', t, col);
    execute format(
      'create policy %I on public.%I for update to authenticated using (public.can_write_event(%I)) with check (public.can_write_event(%I))',
      t || '_update', t, col, col);
    execute format(
      'create policy %I on public.%I for delete to authenticated using (public.can_write_event(%I))',
      t || '_delete', t, col);
  end loop;
end $$;

-- The event itself.
alter table public.events enable row level security;

drop policy if exists events_read on public.events;
create policy events_read on public.events
  for select to authenticated
  using (public.can_read_event(id));

-- No insert policy on purpose: an event inserted on its own would have no
-- owner row and would be unreachable by everyone, including its creator.
-- create_event() writes both rows together.
drop policy if exists events_insert on public.events;

drop policy if exists events_update on public.events;
create policy events_update on public.events
  for update to authenticated
  using (public.can_admin_event(id))
  with check (public.can_admin_event(id));

-- Deleting an event takes every guest, booking and vendor with it, so it is
-- the owner's call alone.
drop policy if exists events_delete on public.events;
create policy events_delete on public.events
  for delete to authenticated
  using (public.is_event_owner(id));

-- Membership. Everyone in an event can see who else is in it; only admins and
-- the owner change anything, and the owner row is out of reach of both
-- (handing an event over goes through transfer_event_ownership()).
alter table public.event_members enable row level security;

drop policy if exists event_members_read on public.event_members;
create policy event_members_read on public.event_members
  for select to authenticated
  using (public.can_read_event(event_id));

drop policy if exists event_members_update on public.event_members;
create policy event_members_update on public.event_members
  for update to authenticated
  using (public.can_admin_event(event_id) and role <> 'owner')
  with check (public.can_admin_event(event_id) and role <> 'owner');

-- An admin can remove anyone but the owner; anyone can remove themselves.
drop policy if exists event_members_delete on public.event_members;
create policy event_members_delete on public.event_members
  for delete to authenticated
  using (
    (public.can_admin_event(event_id) and role <> 'owner')
    or (user_id = auth.uid() and role <> 'owner')
  );

-- No insert policy on purpose: adding a member means resolving an email
-- address to an account, which only invite_to_event() can do.

-- Invitations: an admin manages the event's invitations, and an invited person
-- can see the ones addressed to them.
alter table public.event_invitations enable row level security;

drop policy if exists event_invitations_read on public.event_invitations;
create policy event_invitations_read on public.event_invitations
  for select to authenticated
  using (
    public.can_admin_event(event_id)
    or lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );

drop policy if exists event_invitations_delete on public.event_invitations;
create policy event_invitations_delete on public.event_invitations
  for delete to authenticated
  using (public.can_admin_event(event_id));

grant select, update, delete         on public.events            to authenticated;
grant select, update, delete         on public.event_members     to authenticated;
grant select, delete                 on public.event_invitations to authenticated;

-- ------------------------------------------------------------------
-- 7. The operations RLS can't express on its own
-- ------------------------------------------------------------------

-- Create a wedding and become its owner, in one step. Two writes that must
-- not be seen apart: an event with no owner row is an event nobody can open.
create or replace function public.create_event(
  p_name         text,
  p_wedding_date date default null,
  p_location     text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user  uuid := auth.uid();
  v_base  text;
  v_slug  text;
  v_n     integer := 1;
  v_id    uuid;
begin
  if v_user is null then
    raise exception 'Sign in before creating an event';
  end if;
  if coalesce(btrim(p_name), '') = '' then
    raise exception 'Give the event a name';
  end if;

  v_base := regexp_replace(lower(btrim(p_name)), '[^a-z0-9]+', '-', 'g');
  v_base := btrim(v_base, '-');
  if v_base = '' then
    v_base := 'event';
  end if;
  v_slug := v_base;
  while exists (select 1 from public.events e where e.slug = v_slug) loop
    v_n := v_n + 1;
    v_slug := v_base || '-' || v_n;
  end loop;

  insert into public.events (name, slug, wedding_date, location, created_by)
  values (btrim(p_name), v_slug, p_wedding_date, nullif(btrim(coalesce(p_location, '')), ''), v_user)
  returning id into v_id;

  insert into public.event_members (event_id, user_id, role)
  values (v_id, v_user, 'owner');

  return v_id;
end;
$$;

-- Every event this account can open, with the caller's own role on each.
create or replace function public.my_events()
returns table (
  id           uuid,
  name         text,
  slug         text,
  wedding_date date,
  location     text,
  created_by   uuid,
  role         text,
  member_count integer,
  created_at   timestamptz
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select e.id,
         e.name,
         e.slug,
         e.wedding_date,
         e.location,
         e.created_by,
         m.role,
         (select count(*)::int from public.event_members x where x.event_id = e.id),
         e.created_at
  from public.events e
  join public.event_members m on m.event_id = e.id and m.user_id = auth.uid()
  order by e.wedding_date nulls last, e.name;
$$;

-- Who is in this event. Emails and display names live in auth.users, which is
-- not readable from the client, so they are projected here instead.
create or replace function public.event_members_list(p_event uuid)
returns table (
  user_id      uuid,
  email        text,
  display_name text,
  role         text,
  created_at   timestamptz,
  is_you       boolean
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select m.user_id,
         u.email::text,
         coalesce(nullif(btrim(u.raw_user_meta_data ->> 'display_name'), ''),
                  nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''),
                  nullif(btrim(u.raw_user_meta_data ->> 'name'), '')),
         m.role,
         m.created_at,
         m.user_id = auth.uid()
  from public.event_members m
  join auth.users u on u.id = m.user_id
  where m.event_id = p_event
    and public.can_read_event(p_event)
  order by case m.role when 'owner' then 0 when 'admin' then 1 when 'editor' then 2 else 3 end,
           u.email;
$$;

-- Share an event with someone by email. If they already have an account they
-- are added straight away; if not, the invitation waits for their first
-- sign-in (see claim_my_invitations).
create or replace function public.invite_to_event(
  p_event uuid,
  p_email text,
  p_role  text default 'viewer'
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_user  uuid;
begin
  if not public.can_admin_event(p_event) then
    raise exception 'Only an admin or the owner can share this event';
  end if;
  if p_role not in ('admin', 'editor', 'viewer') then
    raise exception 'Role must be admin, editor or viewer';
  end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'That does not look like an email address';
  end if;

  select u.id into v_user from auth.users u where lower(u.email) = v_email order by u.created_at limit 1;

  if v_user is not null then
    if exists (select 1 from public.event_members m where m.event_id = p_event and m.user_id = v_user) then
      -- Already in: treat a re-invite as "set their role to this".
      update public.event_members
         set role = p_role
       where event_id = p_event
         and user_id = v_user
         and role <> 'owner';
      return jsonb_build_object('status', 'updated', 'email', v_email);
    end if;

    insert into public.event_members (event_id, user_id, role, invited_by)
    values (p_event, v_user, p_role, auth.uid());
    return jsonb_build_object('status', 'added', 'email', v_email);
  end if;

  insert into public.event_invitations (event_id, email, role, invited_by)
  values (p_event, v_email, p_role, auth.uid())
  on conflict (event_id, lower(email)) where accepted_at is null
  do update set role = excluded.role, invited_by = excluded.invited_by, created_at = now();

  return jsonb_build_object('status', 'invited', 'email', v_email);
end;
$$;

-- Called by the app right after sign-in: turns every invitation addressed to
-- this account's email into a real membership.
create or replace function public.claim_my_invitations()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user  uuid := auth.uid();
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_count integer := 0;
  r       record;
begin
  if v_user is null or v_email = '' then
    return 0;
  end if;

  for r in
    select * from public.event_invitations
    where accepted_at is null and lower(email) = v_email
  loop
    insert into public.event_members (event_id, user_id, role, invited_by)
    values (r.event_id, v_user, r.role, r.invited_by)
    on conflict (event_id, user_id) do nothing;

    update public.event_invitations
       set accepted_at = now(), accepted_by = v_user
     where id = r.id;

    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

-- Hand the event to another member. The current owner stays on as an admin.
create or replace function public.transfer_event_ownership(p_event uuid, p_new_owner uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
begin
  if not public.is_event_owner(p_event) then
    raise exception 'Only the owner can hand this event over';
  end if;
  if p_new_owner = v_user then
    return;
  end if;
  if not exists (select 1 from public.event_members m where m.event_id = p_event and m.user_id = p_new_owner) then
    raise exception 'That person is not a member of this event yet';
  end if;

  -- Order matters: the one-owner index rejects the promotion otherwise.
  update public.event_members set role = 'admin' where event_id = p_event and user_id = v_user;
  update public.event_members set role = 'owner' where event_id = p_event and user_id = p_new_owner;
end;
$$;

grant execute on function public.create_event(text, date, text)      to authenticated;
grant execute on function public.my_events()                          to authenticated;
grant execute on function public.event_members_list(uuid)             to authenticated;
grant execute on function public.invite_to_event(uuid, text, text)    to authenticated;
grant execute on function public.claim_my_invitations()               to authenticated;
grant execute on function public.transfer_event_ownership(uuid, uuid) to authenticated;

-- ------------------------------------------------------------------
-- 8. The guest portal stays token-gated, now scoped to one wedding
-- ------------------------------------------------------------------
-- Ceremony slugs are unique across the whole project, but a guest must only
-- ever see the ceremonies of their own wedding — so the join is narrowed to
-- the event their row belongs to.

drop function if exists public.rsvp_events(uuid);
create function public.rsvp_events(p_token uuid)
returns table (
  event_id       text,
  name           text,
  parent_name    text,
  event_date     text,
  start_time     text,
  end_time       text,
  venue_name     text,
  venue_address  text,
  venue_map_url  text,
  dress_code     text,
  guest_note     text,
  hero_image_url text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select e.event_id,
         e.name,
         p.name,
         e.event_date::text,
         to_char(e.start_time, 'HH24:MI'),
         to_char(e.end_time, 'HH24:MI'),
         e.venue_name,
         e.venue_address,
         e.venue_map_url,
         e.dress_code,
         e.guest_note,
         e.hero_image_url
  from public.guests g
  join public.timeline_events e
    on e.event_id = any (coalesce(g.events_invited, '{}'))
   and e.owner_event_id = g.event_id
  left join public.timeline_events p
    on p.event_id = e.parent_event_id
   and p.owner_event_id = g.event_id
  where g.rsvp_token = p_token
  order by e.sort_order, e.event_date nulls last, e.name;
$$;

revoke all on function public.rsvp_events(uuid) from public;
grant execute on function public.rsvp_events(uuid) to anon, authenticated;

-- Same for the room a guest is shown: only rooms booked under their own event.
drop function if exists public.rsvp_room(uuid);
create function public.rsvp_room(p_token uuid)
returns table (
  hotel_name      text,
  hotel_location  text,
  room_label      text,
  slot_number     integer,
  check_in        text,
  check_out       text,
  assignment_date text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select h.name,
         h.location,
         ra.room_label,
         ra.slot_number,
         b.start_date::text,
         b.end_date::text,
         ra.assignment_date::text
  from public.guests g
  join public.room_assignments ra
    on ra.event_id = g.event_id
   and ((g.party_id is not null and ra.party_id = g.party_id) or ra.guest_id = g.id)
  join public.room_bookings b on b.id = ra.room_booking_id
  left join public.hotels h on h.id = b.hotel_id
  where g.rsvp_token = p_token
  order by h.name, ra.slot_number nulls last, ra.assignment_date nulls first;
$$;

revoke all on function public.rsvp_room(uuid) from public;
grant execute on function public.rsvp_room(uuid) to anon, authenticated;

-- The active invite template is now per event, so the app reads it scoped and
-- switching the active one has to stay inside that event.
do $$
begin
  if to_regclass('public.message_templates') is null then
    return;
  end if;

  -- The old index made one template active across the whole project.
  drop index if exists public.message_templates_one_active;
  create unique index if not exists message_templates_one_active_per_event
    on public.message_templates (event_id)
    where is_active;
end $$;

create or replace function public.set_active_message_template(p_id uuid)
returns void
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_event uuid;
begin
  select event_id into v_event from public.message_templates where id = p_id;
  if v_event is null then
    raise exception 'That message no longer exists';
  end if;
  update public.message_templates set is_active = false, updated_at = now()
   where is_active and event_id = v_event;
  update public.message_templates set is_active = true, updated_at = now()
   where id = p_id;
end;
$$;

grant execute on function public.set_active_message_template(uuid) to authenticated;

commit;

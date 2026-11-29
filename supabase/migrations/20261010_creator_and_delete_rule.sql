-- Who added a row, and who may delete it
-- ------------------------------------------------------------------
-- Until now any editor could delete any guest, vendor, car or booking in the
-- event (the deck simply never offered a Delete button). The family's rule:
--
--   * the owner and admins may delete anything in the event;
--   * an editor may delete only what they added themselves.
--
-- That needs to know who added a row, which nothing recorded. So:
--
--   <t>.created_by          the account that inserted the row. Stamped by a
--                           trigger from auth.uid(), never from the client,
--                           and frozen on update so it can't be reassigned.
--                           Rows from before this migration stay null — no
--                           one is recorded as their creator, so only the
--                           owner or an admin can delete them.
--
--   can_delete_row(event, creator)
--                           admin-or-owner, or an editor deleting their own
--                           row. The four delete policies below call it.
--
-- for <t> in guests, vendors, fleet_vehicles, room_bookings.
--
-- One knock-on: room_assignments.guest_id is ON DELETE SET NULL, so deleting
-- a guest who had a room on their own would leave a row holding beds for no
-- one. guests_clear_own_rooms() removes those rows first. Rows that place a
-- party are untouched — the party still exists.
--
-- Safe to re-run.

begin;

-- 1. The column ----------------------------------------------------------------
alter table public.guests         add column if not exists created_by uuid references auth.users(id) on delete set null;
alter table public.vendors        add column if not exists created_by uuid references auth.users(id) on delete set null;
alter table public.fleet_vehicles add column if not exists created_by uuid references auth.users(id) on delete set null;
alter table public.room_bookings  add column if not exists created_by uuid references auth.users(id) on delete set null;

-- 2. Stamped by the database, not by whoever is calling --------------------------
create or replace function public.stamp_created_by()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    -- A signed-in caller is always recorded as themselves. Only a context
    -- with no user at all (a maintenance script) may set it explicitly.
    new.created_by := coalesce(auth.uid(), new.created_by);
  else
    new.created_by := old.created_by;
  end if;
  return new;
end;
$$;

revoke all on function public.stamp_created_by() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['guests', 'vendors', 'fleet_vehicles', 'room_bookings'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_stamp_created_by', t);
    execute format(
      'create trigger %I before insert or update on public.%I for each row execute function public.stamp_created_by()',
      t || '_stamp_created_by', t);
  end loop;
end $$;

-- 3. Who may delete --------------------------------------------------------------
create or replace function public.can_delete_row(p_event uuid, p_creator uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(
    public.can_admin_event(p_event)
    or (public.can_write_event(p_event) and p_creator is not null and p_creator = auth.uid()),
    false);
$$;

revoke all on function public.can_delete_row(uuid, uuid) from public, anon;
grant execute on function public.can_delete_row(uuid, uuid) to authenticated;

do $$
declare t text;
begin
  foreach t in array array['guests', 'vendors', 'fleet_vehicles', 'room_bookings'] loop
    execute format('drop policy if exists %I on public.%I', t || '_delete', t);
    execute format(
      'create policy %I on public.%I for delete to authenticated using (public.can_delete_row(event_id, created_by))',
      t || '_delete', t);
  end loop;
end $$;

-- 4. A deleted guest takes their own rooms with them -----------------------------
create or replace function public.guests_clear_own_rooms()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  delete from public.room_assignments a
   where a.guest_id = old.id
     and a.party_id is null
     and a.reserved_for is null;
  return old;
end;
$$;

revoke all on function public.guests_clear_own_rooms() from public, anon, authenticated;

drop trigger if exists guests_clear_own_rooms_trg on public.guests;
create trigger guests_clear_own_rooms_trg
  before delete on public.guests
  for each row execute function public.guests_clear_own_rooms();

commit;

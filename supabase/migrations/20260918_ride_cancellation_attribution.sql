-- Who called the car off, and a bug that hid every one the family cancelled
-- ------------------------------------------------------------------
-- Three cancellations look identical in the database today: a guest who no
-- longer needs the cab, a driver who cannot take it, and the family calling it
-- off. All three are the same grey pill and the same `status = 'CANCELLED'`, so
-- "how many cabs did guests call off?" — the one question worth asking after a
-- wedding — cannot be answered at all.
--
-- **And there is a live bug underneath it.** The family's cancel is not a
-- function: it is a raw PostgREST update from the Transport tab that sets
-- `status` and nothing else. `driver_manifest` keeps a cancelled trip on the
-- driver's runsheet for two hours precisely so it does not vanish from under
-- someone already on the road to it — but that window keys on `cancelled_at`,
-- which that update never writes. So **a family cancellation reaches no driver
-- at all**: exactly the failure 20260916 fixed for the guest path, still wide
-- open on ours. A driver halfway to the airport simply finds the job gone.
--
-- Hence a trigger, which is new for this table and wants justifying:
--
--   1. The bug above is already shipped. A trigger fixes it the moment this
--      file is applied, with no client deploy and no coordination.
--   2. Only a trigger sits *under* PostgREST. `rides_update` is
--      `to authenticated using can_write_event(...)`, so any editor can PATCH a
--      ride directly — RLS can refuse a row, but it cannot fill in a value. The
--      app itself does exactly that today, and so will whatever is written next
--      in a hurry.
--   3. It is not a new pattern in this project: 20260911 has two of these on
--      `room_assignments` and `timeline_events`, same shape.
--
-- The trigger only ever *fills a gap* — never overwrites. The functions below
-- set attribution themselves and are left alone, so the function body you read
-- stays the truth about the documented path.
--
-- Also here: `ride_declines`, the record of a driver turning a trip down or
-- handing it back. Nothing writes to it yet — 20260920 adds
-- `driver_decline_ride` — but the table and its policy land now so the admin
-- side can be built against a shape that exists.

begin;

-- ------------------------------------------------------------------
-- 1. Attribution columns
-- ------------------------------------------------------------------
alter table public.rides
  add column if not exists cancelled_by         text,
  -- Which of the family, when it was them. `cancelled_by` says the role;
  -- this says the person, the same way events.created_by does.
  add column if not exists cancelled_by_user_id uuid references auth.users (id) on delete set null,
  add column if not exists cancelled_reason     text;

comment on column public.rides.cancelled_by is
  'Who called it off: GUEST (rsvp_ride_cancel), DRIVER, FAMILY (an admin), or SYSTEM for a write with no signed-in user behind it. Null on a ride that was never cancelled, and on cancellations predating 20260918 — those have no honest answer and are deliberately not guessed at.';

-- Named, so it can be found and changed later. 20260913's status CHECK is an
-- unnamed inline one and modifying it means betting on the name Postgres
-- happened to pick; not repeating that.
do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.rides'::regclass
       and conname = 'rides_cancelled_by_known'
  ) then
    alter table public.rides
      add constraint rides_cancelled_by_known
      check (cancelled_by is null
             or cancelled_by in ('GUEST', 'DRIVER', 'FAMILY', 'SYSTEM'));
  end if;
end $$;

-- The admin's "show me what guests called off" query, and nothing else.
create index if not exists rides_cancelled_by_idx
  on public.rides (event_id, cancelled_by)
  where cancelled_by is not null;

-- ------------------------------------------------------------------
-- 2. A driver turning a trip down
-- ------------------------------------------------------------------
-- Deliberately not a status: a decline releases the ride back into the pool
-- and another car takes it, so the *trip* is fine and only the assignment
-- ended. Recording it on the ride would be overwritten by the next dispatch;
-- recording it here keeps the whole history, including a ride two drivers
-- turned down before a third drove it.
create table if not exists public.ride_declines (
  id          bigserial primary key,
  ride_id     uuid not null references public.rides(ride_id)     on delete cascade,
  driver_id   uuid not null references public.drivers(driver_id) on delete cascade,
  event_id    uuid not null references public.events(id)         on delete cascade,
  declined_at timestamptz not null default now(),
  -- Turned down before accepting, or handed back after. Same effect on the
  -- ride; different things to say to the family about the driver.
  kind        text not null default 'DECLINE' check (kind in ('DECLINE', 'DROP')),
  reason      text
);

create index if not exists ride_declines_ride_idx   on public.ride_declines (ride_id, driver_id);
create index if not exists ride_declines_event_idx  on public.ride_declines (event_id, declined_at desc);
create index if not exists ride_declines_driver_idx on public.ride_declines (driver_id, declined_at desc);

-- No unique index on (ride_id, driver_id): the family can hand a ride back to
-- a driver who declined it, and them dropping it a second time is a fact worth
-- keeping. Dispatch de-duplicates for its own purposes with an EXISTS.

alter table public.ride_declines enable row level security;

-- Read-only, and narrower on purpose than the four-verb loop the other
-- transport tables get from 20260913. Nothing in any interface has business
-- writing a decline: it is a by-product of `driver_decline_ride`, which is
-- SECURITY DEFINER and bypasses this policy. Omitting the other three verbs
-- means PostgREST simply refuses them.
drop policy if exists ride_declines_read on public.ride_declines;
create policy ride_declines_read on public.ride_declines
  for select to authenticated using (public.can_read_event(event_id));

-- ------------------------------------------------------------------
-- 3. The trigger
-- ------------------------------------------------------------------
create or replace function public.rides_stamp_cancellation()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.status = 'CANCELLED' and old.status is distinct from 'CANCELLED' then
    -- coalesce throughout: this only ever completes a record somebody else
    -- started. `rsvp_ride_cancel` and `admin_cancel_ride` set their own
    -- attribution and pass straight through untouched.
    new.cancelled_at         := coalesce(new.cancelled_at, now());
    new.cancelled_by         := coalesce(
                                  new.cancelled_by,
                                  case when auth.uid() is not null then 'FAMILY' else 'SYSTEM' end);
    new.cancelled_by_user_id := coalesce(new.cancelled_by_user_id, auth.uid());
  end if;

  -- Nobody un-cancels a ride on purpose, but `saveReassign` in the Transport
  -- tab will happily set a cancelled ride back to SCHEDULED. If that happens
  -- the attribution must go with it, rather than lingering and claiming a live
  -- trip was called off.
  if new.status <> 'CANCELLED' and old.status = 'CANCELLED' then
    new.cancelled_at         := null;
    new.cancelled_by         := null;
    new.cancelled_by_user_id := null;
    new.cancelled_reason     := null;
  end if;

  return new;
end;
$$;

-- No `of status` column list, unlike 20260911's two triggers: those watch a
-- foreign key, this watches a *transition*. A missed fire here is a silent
-- hole in the record, an extra fire costs microseconds on a table updated a
-- few thousand times across an entire wedding.
drop trigger if exists rides_stamp_cancellation_trg on public.rides;
create trigger rides_stamp_cancellation_trg
  before update on public.rides
  for each row execute function public.rides_stamp_cancellation();

-- ------------------------------------------------------------------
-- 4. The guest's own cancellation says so
-- ------------------------------------------------------------------
-- Required in this file, not a nicety. This runs on the anon path, where
-- `auth.uid()` is null — so without an explicit value the trigger above would
-- stamp every guest cancellation 'SYSTEM' and the filter the family actually
-- asked for would be empty.
--
-- Same signature, same return type, so this stays a replace and the anon grant
-- survives. Restated at the end anyway, per 20260914's habit.
create or replace function public.rsvp_ride_cancel(p_token uuid, p_ride_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare v_guest text;
begin
  select g.id into v_guest from public.guests g where g.rsvp_token = p_token;
  if v_guest is null then
    return false;
  end if;

  -- Their own ride, and only before they are actually in the car.
  update public.rides r
     set status       = 'CANCELLED',
         cancelled_at = now(),
         cancelled_by = 'GUEST'
   where r.ride_id = p_ride_id
     and r.status in ('PENDING_DISPATCH', 'SCHEDULED', 'EN_ROUTE')
     and exists (select 1 from public.ride_guests rg
                  where rg.ride_id = r.ride_id and rg.guest_id = v_guest);

  return found;
end;
$$;

-- ------------------------------------------------------------------
-- 5. The family's cancellation, with a reason
-- ------------------------------------------------------------------
-- The trigger already makes the raw update the app does today *correct*; this
-- exists because the trigger cannot invent a reason, and the reason is most of
-- the value of a filterable record.
--
-- The event is not a parameter — it is derived from the ride and then checked
-- the usual way, the same shape `admin_set_driver_pin` uses.
--
-- IN_PROGRESS is cancellable here where it is not for a guest: the guest is in
-- the car by then and that is a conversation, but the family are the ones who
-- deal with a genuine emergency. The interface should word that confirmation
-- differently.
create or replace function public.admin_cancel_ride(p_ride_id uuid, p_reason text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare v_event uuid;
begin
  select event_id into v_event from public.rides where ride_id = p_ride_id;
  if v_event is null or not public.can_write_event(v_event) then
    raise exception 'not authorised';
  end if;

  update public.rides
     set status               = 'CANCELLED',
         cancelled_at         = now(),
         cancelled_by         = 'FAMILY',
         cancelled_by_user_id = auth.uid(),
         cancelled_reason     = nullif(left(coalesce(p_reason, ''), 300), '')
   where ride_id = p_ride_id
     and status in ('PENDING_DISPATCH', 'SCHEDULED', 'EN_ROUTE', 'IN_PROGRESS');

  return found;
end;
$$;

-- ------------------------------------------------------------------
-- 6. Assigning by hand
-- ------------------------------------------------------------------
-- Replaces the Transport tab's raw update, which took the vehicle from the
-- browser's own copy of the fleet list — a stale tab could pin a car to a
-- driver who no longer drives it. Here the vehicle comes off the driver's own
-- row, and the driver is checked to belong to this wedding.
create or replace function public.admin_assign_ride(p_ride_id uuid, p_driver uuid)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_event   uuid;
  v_vehicle uuid;
begin
  select event_id into v_event from public.rides where ride_id = p_ride_id;
  if v_event is null then
    return 'NOT_FOUND';
  end if;
  if not public.can_write_event(v_event) then
    raise exception 'not authorised';
  end if;

  -- Null means "hand it back to auto-dispatch", which is a legitimate choice.
  if p_driver is not null then
    select d.vehicle_id into v_vehicle
      from public.drivers d
     where d.driver_id = p_driver and d.event_id = v_event;
    if not found then
      return 'DRIVER_NOT_IN_EVENT';
    end if;
  end if;

  update public.rides
     set driver_id  = p_driver,
         vehicle_id = v_vehicle,
         status     = case when p_driver is null then 'PENDING_DISPATCH' else 'SCHEDULED' end
   where ride_id = p_ride_id;

  return 'OK';
end;
$$;

-- ------------------------------------------------------------------
-- 7. Grants
-- ------------------------------------------------------------------
-- 20260912's rule: revoke from `public, anon` first — Supabase grants EXECUTE
-- to anon by name as well as to PUBLIC — then grant back only where needed.
revoke all on function public.rsvp_ride_cancel(uuid, uuid) from public, anon;
grant execute on function public.rsvp_ride_cancel(uuid, uuid) to anon, authenticated;

revoke all on function public.admin_cancel_ride(uuid, text) from public, anon;
revoke all on function public.admin_assign_ride(uuid, uuid) from public, anon;
grant execute on function public.admin_cancel_ride(uuid, text) to authenticated;
grant execute on function public.admin_assign_ride(uuid, uuid) to authenticated;

-- The trigger function is called by Postgres, never by a client.
revoke all on function public.rides_stamp_cancellation() from public, anon, authenticated;

commit;

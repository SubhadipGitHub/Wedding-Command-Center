-- No car and no guest booked twice at the same time
-- ------------------------------------------------------------------
-- Until now the overlap rules lived in the places that *choose*: auto-dispatch
-- (transport_supply) and booking a car by hand (admin_assign_vehicle). A
-- driver pinned in the planner, a hand reassignment, or a guest booking a
-- second cab for the same hour went straight through. Two rules now hold for
-- every writer, enforced on the rows themselves:
--
--   One car, one trip at a time.
--     A ride holding a car (SCHEDULED, EN_ROUTE, IN_PROGRESS) may not overlap
--     another ride holding the same car. Each ride lasts its
--     est_duration_minutes, 90 when it has none — the same window dispatch
--     uses. Checked when a ride gets a car, changes time or length, or comes
--     back into a holding status; a trip moving from booked to under way is
--     not re-checked.
--
--   One guest, one ride at a time.
--     A guest may not be on two live rides (PENDING_DISPATCH through
--     IN_PROGRESS) whose windows overlap, in the same car or different ones.
--     Checked when a guest is put on a ride, and when a live ride changes
--     time or length or is brought back from cancelled. An ASAP request
--     re-timed by dispatch is not re-checked: "now" is not a time the guest
--     chose.
--
-- Refusals are plain sentences the deck shows as they are. Each carries a
-- HINT the app can key on (RIDE_CAR_OVERLAP / RIDE_GUEST_OVERLAP) — the guest
-- page rewords the guest one in the guest's own voice — and the DETAIL is the
-- id of the ride in the way.
--
-- The dispatch sweeps (redispatch_due_rides, dispatch_queued_rides) now try
-- each ride on its own, so a refusal on one never stops the sweep for the
-- rest. Bodies otherwise as 20261025.
--
-- Checked before writing (2026-12-05): no live overlaps exist for either rule,
-- so nothing already booked is put in breach.
--
-- Safe to re-run.

begin;

-- "10:30–11:15 on 12 Dec", Kolkata time. Internal.
create or replace function public.ride_window_text(p_start timestamptz, p_minutes integer)
returns text
language sql
stable
set search_path = public, pg_temp
as $$
  select to_char(p_start at time zone 'Asia/Kolkata', 'HH24:MI') || '–'
      || to_char((p_start + make_interval(mins => coalesce(p_minutes, 90))) at time zone 'Asia/Kolkata', 'HH24:MI')
      || ' on ' || to_char(p_start at time zone 'Asia/Kolkata', 'FMDD Mon');
$$;

-- ------------------------------------------------------------------
-- 1. One car, one trip at a time
-- ------------------------------------------------------------------
-- Named so it sorts after rides_estimate_duration: BEFORE triggers fire in
-- name order, and the estimate has to be filled in before the window is.
create or replace function public.rides_guard_car_overlap()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  c     record;
  v_car text;
begin
  if new.vehicle_id is null or new.status not in ('SCHEDULED', 'EN_ROUTE', 'IN_PROGRESS') then
    return new;
  end if;
  if tg_op = 'UPDATE'
     and new.vehicle_id is not distinct from old.vehicle_id
     and new.scheduled_time = old.scheduled_time
     and new.est_duration_minutes is not distinct from old.est_duration_minutes
     and old.status in ('SCHEDULED', 'EN_ROUTE', 'IN_PROGRESS') then
    return new;
  end if;

  -- Two writers booking the same car at the same moment take turns.
  perform pg_advisory_xact_lock(hashtext('wcd_car:' || new.vehicle_id::text));

  select r.ride_id, r.scheduled_time, r.est_duration_minutes, g.name as guest
    into c
    from public.rides r
    left join public.guests g on g.id = r.requested_by_guest_id
   where r.vehicle_id = new.vehicle_id
     and r.ride_id <> new.ride_id
     and r.status in ('SCHEDULED', 'EN_ROUTE', 'IN_PROGRESS')
     and r.scheduled_time < new.scheduled_time + make_interval(mins => coalesce(new.est_duration_minutes, 90))
     and r.scheduled_time + make_interval(mins => coalesce(r.est_duration_minutes, 90)) > new.scheduled_time
   order by r.scheduled_time
   limit 1;

  if found then
    select fv.vehicle_name || coalesce(' (' || nullif(btrim(fv.vehicle_plate), '') || ')', '')
      into v_car
      from public.fleet_vehicles fv where fv.id = new.vehicle_id;
    raise exception using
      errcode = 'P0001',
      message = format('%s is already booked %s%s. A car can only do one trip at a time — pick another car or another time.',
                       coalesce(v_car, 'That car'),
                       public.ride_window_text(c.scheduled_time, c.est_duration_minutes),
                       coalesce(' for ' || c.guest, '')),
      hint    = 'RIDE_CAR_OVERLAP',
      detail  = c.ride_id::text;
  end if;

  return new;
end;
$$;

drop trigger if exists rides_guard_car_overlap_trg on public.rides;
create trigger rides_guard_car_overlap_trg
  before insert or update on public.rides
  for each row execute function public.rides_guard_car_overlap();

-- ------------------------------------------------------------------
-- 2. One guest, one ride at a time
-- ------------------------------------------------------------------
-- Raises if this guest is on another live ride overlapping the window.
-- Internal; both triggers below call it.
create or replace function public.assert_guest_free(
  p_guest text, p_ride uuid, p_start timestamptz, p_minutes integer
) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  c      record;
  v_name text;
begin
  perform pg_advisory_xact_lock(hashtext('wcd_guest:' || p_guest));

  select r.ride_id, r.scheduled_time, r.est_duration_minutes,
         pl.name as pickup, dl.name as dropoff
    into c
    from public.ride_guests rg
    join public.rides r on r.ride_id = rg.ride_id
    left join public.authorized_locations pl on pl.id = r.pickup_location_id
    left join public.authorized_locations dl on dl.id = r.dropoff_location_id
   where rg.guest_id = p_guest
     and r.ride_id <> p_ride
     and r.status in ('PENDING_DISPATCH', 'SCHEDULED', 'EN_ROUTE', 'IN_PROGRESS')
     and r.scheduled_time < p_start + make_interval(mins => coalesce(p_minutes, 90))
     and r.scheduled_time + make_interval(mins => coalesce(r.est_duration_minutes, 90)) > p_start
   order by r.scheduled_time
   limit 1;

  if found then
    select g.name into v_name from public.guests g where g.id = p_guest;
    raise exception using
      errcode = 'P0001',
      message = format('%s already has a ride %s%s. Nobody can be in two cars at once — change the time, or cancel the other ride first.',
                       coalesce(v_name, 'This guest'),
                       public.ride_window_text(c.scheduled_time, c.est_duration_minutes),
                       case when c.pickup is not null or c.dropoff is not null
                            then ' (' || coalesce(c.pickup, '—') || ' → ' || coalesce(c.dropoff, '—') || ')'
                            else '' end),
      hint    = 'RIDE_GUEST_OVERLAP',
      detail  = c.ride_id::text;
  end if;
end;
$$;

-- A guest is put on a ride.
create or replace function public.ride_guests_guard_overlap()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare r public.rides%rowtype;
begin
  select * into r from public.rides where ride_id = new.ride_id;
  if not found or r.status not in ('PENDING_DISPATCH', 'SCHEDULED', 'EN_ROUTE', 'IN_PROGRESS') then
    return new;
  end if;
  perform public.assert_guest_free(new.guest_id, r.ride_id, r.scheduled_time, r.est_duration_minutes);
  return new;
end;
$$;

drop trigger if exists ride_guests_guard_overlap_trg on public.ride_guests;
create trigger ride_guests_guard_overlap_trg
  before insert or update of guest_id, ride_id on public.ride_guests
  for each row execute function public.ride_guests_guard_overlap();

-- A live ride moves, grows, or comes back from cancelled: everyone on it is
-- checked again.
create or replace function public.rides_guard_guest_overlap()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare g record;
begin
  if new.status not in ('PENDING_DISPATCH', 'SCHEDULED', 'EN_ROUTE', 'IN_PROGRESS') then
    return new;
  end if;
  if new.scheduled_time = old.scheduled_time
     and new.est_duration_minutes is not distinct from old.est_duration_minutes
     and old.status in ('PENDING_DISPATCH', 'SCHEDULED', 'EN_ROUTE', 'IN_PROGRESS') then
    return new;
  end if;
  -- Dispatch rolling an ASAP request forward to "now".
  if new.is_asap and new.status = 'PENDING_DISPATCH' and old.status = 'PENDING_DISPATCH'
     and new.est_duration_minutes is not distinct from old.est_duration_minutes then
    return new;
  end if;

  for g in select rg.guest_id from public.ride_guests rg where rg.ride_id = new.ride_id loop
    perform public.assert_guest_free(g.guest_id, new.ride_id, new.scheduled_time, new.est_duration_minutes);
  end loop;
  return new;
end;
$$;

drop trigger if exists rides_guard_guest_overlap_trg on public.rides;
create trigger rides_guard_guest_overlap_trg
  before update on public.rides
  for each row execute function public.rides_guard_guest_overlap();

-- ------------------------------------------------------------------
-- 3. One refused ride never stops a sweep
-- ------------------------------------------------------------------
create or replace function public.dispatch_queued_rides(p_event uuid default null)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  r       record;
  v_count integer := 0;
begin
  for r in
    select ride_id
      from public.rides
     where status = 'PENDING_DISPATCH'
       and dispatch_mode = 'AUTO'
       and driver_id is null
       and (p_event is null or event_id = p_event)
     order by queued_at nulls first
     limit 20
  loop
    begin
      perform public.dispatch_ride(r.ride_id);
      v_count := v_count + 1;
    exception when others then
      raise notice 'dispatch_queued_rides: ride % skipped: %', r.ride_id, sqlerrm;
    end;
  end loop;

  return v_count;
end;
$$;

create or replace function public.redispatch_due_rides(p_event uuid)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  r       record;
  v_count integer := 0;
begin
  if not public.can_write_event(p_event) then
    raise exception 'not authorised';
  end if;

  perform public.expire_stale_rides(p_event);

  for r in
    select ride_id
      from public.rides
     where event_id = p_event
       and dispatch_mode = 'AUTO'
       and accepted_at is null
       and (status = 'PENDING_DISPATCH'
            or (status = 'SCHEDULED'
                and scheduled_time <= now() + interval '90 minutes'
                and scheduled_time >= now() - interval '30 minutes'))
     order by scheduled_time
  loop
    begin
      perform public.dispatch_ride(r.ride_id);
      v_count := v_count + 1;
    exception when others then
      raise notice 'redispatch_due_rides: ride % skipped: %', r.ride_id, sqlerrm;
    end;
  end loop;

  return v_count;
end;
$$;

-- ------------------------------------------------------------------
-- 4. Grants
-- ------------------------------------------------------------------
revoke all on function public.ride_window_text(timestamptz, integer)                 from public, anon, authenticated;
revoke all on function public.assert_guest_free(text, uuid, timestamptz, integer)     from public, anon, authenticated;
revoke all on function public.rides_guard_car_overlap()                               from public, anon, authenticated;
revoke all on function public.ride_guests_guard_overlap()                             from public, anon, authenticated;
revoke all on function public.rides_guard_guest_overlap()                             from public, anon, authenticated;
revoke all on function public.dispatch_queued_rides(uuid)                             from public, anon, authenticated;
revoke all on function public.redispatch_due_rides(uuid) from public, anon;
grant execute on function public.redispatch_due_rides(uuid) to authenticated;

commit;

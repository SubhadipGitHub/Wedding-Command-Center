-- Fleet rate contracts, vehicle hours, duplicate cars, planned rides
-- ------------------------------------------------------------------
-- Four things the transport board could not express:
--
--   1. Cars hired in bulk. Ten identical Innovas from one vendor are booked
--      long before anyone knows their registration numbers, so the deck now
--      duplicates a vehicle with the plate left empty ("TBA"). The plate stays
--      unique per wedding once it is filled in; empty plates are exempt.
--
--   2. How a car is priced. `rate_type` FIXED is an amount per day or for the
--      whole hire; PACKAGE is a daily base covering `pkg_hours` / `pkg_km`, with
--      `extra_hour_rate` / `extra_km_rate` beyond it. `extra_charges` lists the
--      rest (driver bata, night charge, tolls, parking, permits) as
--      [{label, amount, basis}] where basis is DAY | TRIP | ONCE | ACTUALS.
--      `total_cost` stays the agreed figure; the deck estimates against it.
--
--   3. When a car is available in the day. `avail_from` / `avail_to` are daily
--      hours (Kolkata time). Both null is all day; `avail_to` earlier than
--      `avail_from` runs overnight, the same convention as driver_shifts.
--      Dispatch now respects them.
--
--   4. Rides the family plans. `admin_create_ride` raises a pickup, drop or
--      transfer for one or more guests at a set time, pinned to a driver or
--      left to auto-dispatch. Every ride gets `est_duration_minutes` — given by
--      the family or estimated from the distance between the two points — and
--      dispatch now checks real overlap against it instead of a blind ±90
--      minutes. A ride with no estimate still counts as 90, so nothing booked
--      before this migration changes behaviour.
--
-- New columns:
--   fleet_vehicles: rate_type, rate_amount, rate_per, pkg_hours, pkg_km,
--                   extra_hour_rate, extra_km_rate, extra_charges,
--                   avail_from, avail_to; vehicle_plate becomes nullable
--   rides:          est_duration_minutes, ride_kind, planned_by
--
-- Not destructive: the plate index is replaced by a narrower one that admits
-- strictly more rows, and every new column is nullable or defaulted.
--
-- Safe to re-run.

begin;

-- ------------------------------------------------------------------
-- 1. Plates can wait
-- ------------------------------------------------------------------
alter table public.fleet_vehicles alter column vehicle_plate drop not null;

drop index if exists public.fleet_vehicles_plate_key;
create unique index if not exists fleet_vehicles_plate_key
  on public.fleet_vehicles (event_id, upper(replace(vehicle_plate, ' ', '')))
  where nullif(btrim(vehicle_plate), '') is not null;

-- ------------------------------------------------------------------
-- 2. Rate contract and daily hours
-- ------------------------------------------------------------------
alter table public.fleet_vehicles add column if not exists rate_type       text    not null default 'FIXED';
alter table public.fleet_vehicles add column if not exists rate_amount     numeric;
alter table public.fleet_vehicles add column if not exists rate_per        text    not null default 'DAY';
alter table public.fleet_vehicles add column if not exists pkg_hours       numeric;
alter table public.fleet_vehicles add column if not exists pkg_km          numeric;
alter table public.fleet_vehicles add column if not exists extra_hour_rate numeric;
alter table public.fleet_vehicles add column if not exists extra_km_rate   numeric;
alter table public.fleet_vehicles add column if not exists extra_charges   jsonb   not null default '[]'::jsonb;
alter table public.fleet_vehicles add column if not exists avail_from      time;
alter table public.fleet_vehicles add column if not exists avail_to        time;

do $$
begin
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.fleet_vehicles'::regclass
                    and conname = 'fleet_vehicles_rate_type_check') then
    alter table public.fleet_vehicles add constraint fleet_vehicles_rate_type_check
      check (rate_type in ('FIXED', 'PACKAGE'));
  end if;
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.fleet_vehicles'::regclass
                    and conname = 'fleet_vehicles_rate_per_check') then
    alter table public.fleet_vehicles add constraint fleet_vehicles_rate_per_check
      check (rate_per in ('DAY', 'HIRE'));
  end if;
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.fleet_vehicles'::regclass
                    and conname = 'fleet_vehicles_rates_nonneg') then
    alter table public.fleet_vehicles add constraint fleet_vehicles_rates_nonneg
      check (coalesce(rate_amount, 0) >= 0 and coalesce(pkg_hours, 0) >= 0
             and coalesce(pkg_km, 0) >= 0 and coalesce(extra_hour_rate, 0) >= 0
             and coalesce(extra_km_rate, 0) >= 0);
  end if;
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.fleet_vehicles'::regclass
                    and conname = 'fleet_vehicles_extra_charges_array') then
    alter table public.fleet_vehicles add constraint fleet_vehicles_extra_charges_array
      check (jsonb_typeof(extra_charges) = 'array' and jsonb_array_length(extra_charges) <= 20);
  end if;
  -- Both or neither, and never equal (which would be ambiguous: nothing, or
  -- the whole day?).
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.fleet_vehicles'::regclass
                    and conname = 'fleet_vehicles_avail_span') then
    alter table public.fleet_vehicles add constraint fleet_vehicles_avail_span
      check ((avail_from is null) = (avail_to is null)
             and (avail_from is null or avail_from <> avail_to));
  end if;
end $$;

-- Is this car available at that instant? Hire dates and daily hours. Internal:
-- only transport_supply calls it.
create or replace function public.vehicle_available_at(p_vehicle uuid, p_when timestamptz)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with local as (
    select (p_when at time zone 'Asia/Kolkata')::date as d,
           (p_when at time zone 'Asia/Kolkata')::time as t
  )
  select exists (
    select 1
      from public.fleet_vehicles fv, local l
     where fv.id = p_vehicle
       and p_when is not null
       and (fv.hire_start is null or fv.hire_start <= l.d)
       and (fv.hire_end   is null or fv.hire_end   >= l.d)
       and (
         fv.avail_from is null
         or (fv.avail_to > fv.avail_from and l.t >= fv.avail_from and l.t < fv.avail_to)
         or (fv.avail_to < fv.avail_from and (l.t >= fv.avail_from or l.t < fv.avail_to))
       )
  );
$$;

-- ------------------------------------------------------------------
-- 3. Rides know how long they take, and who planned them
-- ------------------------------------------------------------------
alter table public.rides add column if not exists est_duration_minutes integer;
alter table public.rides add column if not exists ride_kind            text;
alter table public.rides add column if not exists planned_by           uuid references auth.users(id) on delete set null;

do $$
begin
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.rides'::regclass
                    and conname = 'rides_est_duration_range') then
    alter table public.rides add constraint rides_est_duration_range
      check (est_duration_minutes is null or est_duration_minutes between 5 and 1440);
  end if;
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.rides'::regclass
                    and conname = 'rides_kind_check') then
    alter table public.rides add constraint rides_kind_check
      check (ride_kind is null or ride_kind in ('PICKUP', 'DROP', 'TRANSFER'));
  end if;
end $$;

-- Straight-line distance × 1.4 for roads, at 30 km/h city traffic, plus a
-- quarter of an hour for loading bags. Rounded up to five minutes and kept
-- between 20 minutes and 10 hours. lib/transport.ts estimateRideMinutes is
-- the same formula; change both together.
create or replace function public.estimate_ride_minutes(p_pickup uuid, p_dropoff uuid)
returns integer
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select least(600, greatest(20,
           (ceil((public.haversine_meters(a.lat, a.lng, b.lat, b.lng) / 1000.0 * 1.4
                  / 30.0 * 60 + 15) / 5.0) * 5)::integer))
    from public.authorized_locations a, public.authorized_locations b
   where a.id = p_pickup and b.id = p_dropoff;
$$;

create or replace function public.rides_estimate_duration()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.est_duration_minutes is null
     and new.pickup_location_id is not null
     and new.dropoff_location_id is not null then
    new.est_duration_minutes := public.estimate_ride_minutes(new.pickup_location_id,
                                                             new.dropoff_location_id);
  end if;
  return new;
end;
$$;

drop trigger if exists rides_estimate_duration on public.rides;
create trigger rides_estimate_duration
  before insert on public.rides
  for each row execute function public.rides_estimate_duration();

-- ------------------------------------------------------------------
-- 4. Dispatch checks real overlap and the car's hours
-- ------------------------------------------------------------------
-- Same signature, columns and order as 20260920, so callers and grants stand.
-- Two changes only:
--   * the ±90 minute clause becomes an interval overlap, each ride lasting its
--     estimate (90 when it has none — identical to the old rule then);
--   * the car must be available at that time (hire dates and daily hours).
create or replace function public.transport_supply(
  p_event        uuid,
  p_when         timestamptz,
  p_party        integer,
  p_pickup       uuid,
  p_exclude_ride uuid
) returns table (
  driver_id      uuid,
  vehicle_id     uuid,
  vehicle_name   text,
  seats          integer,
  distance_m     double precision,
  is_live        boolean,
  rides_that_day integer,
  driver_since   timestamptz
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with pick as (
    select l.lat, l.lng
      from public.authorized_locations l
     where l.id = p_pickup and l.event_id = p_event
  ),
  ride_day as (
    select (p_when at time zone 'Asia/Kolkata')::date as ist_date
  ),
  this_ride as (
    select p_when as starts,
           p_when + make_interval(mins => coalesce(
             (select r.est_duration_minutes from public.rides r where r.ride_id = p_exclude_ride),
             90)) as ends
  )
  select d.driver_id,
         d.vehicle_id,
         fv.vehicle_name,
         fv.seats,
         case when dl.driver_id is not null
               and dl.last_updated > now() - interval '10 minutes'
              then public.haversine_meters(dl.lat, dl.lng,
                                           (select lat from pick),
                                           (select lng from pick))
         end,
         coalesce(dl.last_updated > now() - interval '10 minutes', false),
         (select count(*)::integer
            from public.rides r2
           where r2.driver_id = d.driver_id
             and r2.status in ('SCHEDULED', 'EN_ROUTE', 'IN_PROGRESS', 'COMPLETED')
             and (r2.scheduled_time at time zone 'Asia/Kolkata')::date = (select ist_date from ride_day)),
         d.created_at
    from public.drivers d
    join public.fleet_vehicles fv
      on fv.id = d.vehicle_id and fv.event_id = d.event_id
    left join public.driver_locations dl on dl.driver_id = d.driver_id
   where d.event_id = p_event
     and d.is_active
     and fv.seats >= greatest(coalesce(p_party, 1), 1)
     and public.vehicle_available_at(fv.id, p_when)
     and public.driver_on_duty(d.driver_id, p_when)
     and not exists (
       select 1
         from public.rides r, this_ride t
        where r.driver_id = d.driver_id
          and (p_exclude_ride is null or r.ride_id <> p_exclude_ride)
          and r.status in ('SCHEDULED', 'EN_ROUTE', 'IN_PROGRESS')
          and r.scheduled_time < t.ends
          and r.scheduled_time + make_interval(mins => coalesce(r.est_duration_minutes, 90)) > t.starts
     )
     -- A driver who already turned this exact trip down is not offered it
     -- again (20260920). Scoped to the ride, never to the driver.
     and (p_exclude_ride is null or not exists (
       select 1
         from public.ride_declines dc
        where dc.ride_id = p_exclude_ride
          and dc.driver_id = d.driver_id
     ));
$$;

-- ------------------------------------------------------------------
-- 5. The family plans a ride
-- ------------------------------------------------------------------
-- Guests are required: the driver starts a trip with a guest's PIN, so a ride
-- with nobody on it could never begin. The first guest is recorded as the
-- requester so every view that names "who asked" still has an answer;
-- `planned_by` says it was the family.
--
-- A pinned driver is taken as the family's decision and is not overlap-checked
-- here — the deck warns before sending. Leaving it null hands the ride to
-- dispatch, which does check.
create or replace function public.admin_create_ride(
  p_event       uuid,
  p_pickup      uuid,
  p_dropoff     uuid,
  p_when        timestamptz,
  p_party       integer,
  p_guests      text[],
  p_kind        text,
  p_est_minutes integer,
  p_driver      uuid,
  p_ref         text,
  p_notes       text
) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_ride    uuid;
  v_vehicle uuid;
  v_guests  text[];
  v_party   integer;
  v_g       text;
begin
  if not public.can_write_event(p_event) then
    raise exception 'not authorised';
  end if;

  if p_pickup is null or p_dropoff is null or p_pickup = p_dropoff then
    raise exception 'Pick a different pickup and drop-off point';
  end if;

  if not exists (select 1 from public.authorized_locations where id = p_pickup and event_id = p_event)
     or not exists (select 1 from public.authorized_locations where id = p_dropoff and event_id = p_event) then
    raise exception 'That pickup or drop-off point is not on this wedding';
  end if;

  if p_when is null then
    raise exception 'Choose when the car is needed';
  end if;

  if p_kind is not null and p_kind not in ('PICKUP', 'DROP', 'TRANSFER') then
    raise exception 'Unknown ride type';
  end if;

  if p_est_minutes is not null and (p_est_minutes < 5 or p_est_minutes > 1440) then
    raise exception 'Estimated time must be between 5 minutes and 24 hours';
  end if;

  select array_agg(distinct g) into v_guests
    from unnest(coalesce(p_guests, '{}'::text[])) g
   where g is not null and g <> '';

  if v_guests is null or cardinality(v_guests) = 0 then
    raise exception 'Add at least one guest — the driver starts the trip with their PIN';
  end if;

  if cardinality(v_guests) > 60 then
    raise exception 'Too many guests for one car';
  end if;

  if (select count(*) from public.guests where id = any(v_guests) and event_id = p_event)
     <> cardinality(v_guests) then
    raise exception 'One of those guests is not on this wedding';
  end if;

  if p_driver is not null then
    select d.vehicle_id into v_vehicle
      from public.drivers d
     where d.driver_id = p_driver and d.event_id = p_event;
    if not found then
      raise exception 'That driver is not on this wedding';
    end if;
  end if;

  v_party := least(60, greatest(coalesce(p_party, cardinality(v_guests)), 1));

  insert into public.rides (
    event_id, requested_by_guest_id, pickup_location_id, dropoff_location_id,
    scheduled_time, party_size, flight_train_ref, notes, status,
    est_duration_minutes, ride_kind, planned_by
  ) values (
    p_event, v_guests[1], p_pickup, p_dropoff,
    p_when, v_party, nullif(left(coalesce(p_ref, ''), 40), ''),
    nullif(left(coalesce(p_notes, ''), 500), ''), 'PENDING_DISPATCH',
    p_est_minutes, p_kind, auth.uid()
  ) returning ride_id into v_ride;

  foreach v_g in array v_guests loop
    insert into public.ride_guests (ride_id, guest_id, event_id, pin)
    values (v_ride, v_g, p_event, public.gen_ride_pin());
  end loop;

  if p_driver is not null then
    update public.rides
       set driver_id = p_driver, vehicle_id = v_vehicle, status = 'SCHEDULED'
     where ride_id = v_ride;
  else
    perform public.dispatch_ride(v_ride);
  end if;

  return v_ride;
end;
$$;

-- ------------------------------------------------------------------
-- 6. Grants
-- ------------------------------------------------------------------
-- Internal helpers: called only by other definer functions and the trigger.
revoke all on function public.vehicle_available_at(uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.estimate_ride_minutes(uuid, uuid)      from public, anon, authenticated;
revoke all on function public.rides_estimate_duration()              from public, anon, authenticated;
-- Restated after the replace, per 20260914's habit.
revoke all on function public.transport_supply(uuid, timestamptz, integer, uuid, uuid) from public, anon, authenticated;

revoke all on function public.admin_create_ride(uuid, uuid, uuid, timestamptz, integer, text[], text, integer, uuid, text, text) from public, anon;
grant execute on function public.admin_create_ride(uuid, uuid, uuid, timestamptz, integer, text[], text, integer, uuid, text, text) to authenticated;

commit;

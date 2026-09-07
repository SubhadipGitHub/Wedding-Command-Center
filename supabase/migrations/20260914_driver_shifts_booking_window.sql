-- Driver work timings, a real booking window, and nearby-car availability
-- ------------------------------------------------------------------
-- Follows on from 20260913_transport_fleet.sql and fixes three things that
-- migration left open:
--
--   1. `rsvp_ride_request` hard-coded the travel window to 8–16 December 2026.
--      A second wedding in the same database could not book a cab at all, and
--      changing the dates meant changing the migration. The window is now
--      derived from the event's own ceremonies (or an explicit override) and
--      intersected with the days a hired car and an on-duty driver actually
--      exist, so a guest can only ask for a cab on a day we can serve.
--
--   2. Drivers had no hours. Dispatch would happily hand a 3 a.m. airport run
--      to a driver who finished at 11 p.m. `driver_shifts` gives each driver
--      per-date working hours (overnight shifts included) and every dispatch
--      path now respects them.
--
--   3. A guest requesting a cab had no idea whether anyone was free. The new
--      `transport_nearby_drivers` answers that in aggregate — how many cars,
--      the nearest one to the nearest half-kilometre, a rough ETA — and
--      deliberately no driver name, phone, id or coordinate. Live positions
--      stay behind `ride_driver_position`, which still only answers while the
--      guest's own ride is under way.
--
-- Security model is unchanged from 20260911/20260912/20260913: every table
-- carries `event_id` behind RLS keyed on can_read_event / can_write_event,
-- guests and drivers reach their slice only through SECURITY DEFINER
-- functions, and only those functions are granted to `anon`.

-- A note on the time zone: everything below says 'Asia/Kolkata', not the
-- 'Asia/Calcutta' 20260913 used. They are the same zone, but Calcutta is a
-- deprecated backward-compatibility link that a trimmed tzdata build can omit
-- entirely — and when it is missing Postgres raises "time zone not
-- recognized" at run time rather than at deploy time, which would take
-- dispatch and every ride request down with it. Kolkata is the canonical
-- name. 20260913's two remaining users of the old spelling (dispatch_ride and
-- rsvp_ride_request) are both replaced in this file, so nothing is left
-- depending on the link.

begin;

-- ------------------------------------------------------------------
-- 0. A three-valued-logic hole in the permission predicates
-- ------------------------------------------------------------------
-- Found while adding the roster functions below, and fixed here because every
-- caller of these three is repaired the moment they are redefined.
--
-- `event_role()` returns NULL for someone who is not a member of the event at
-- all. `NULL in ('owner', 'admin', 'editor')` is NULL, not false — so
-- can_write_event() returned NULL rather than false for a stranger, `not NULL`
-- is also NULL, and every guard written as
--
--     if not public.can_write_event(p_event) then raise exception ...
--
-- simply fell through. Because those guards sit inside SECURITY DEFINER
-- functions, which bypass RLS by design, any signed-in account that knew an
-- event's id could call admin_create_driver, admin_set_driver_pin,
-- redispatch_due_rides and the rest against a wedding that was not theirs.
--
-- can_read_event() was never affected — `is not null` already yields a real
-- boolean — which is why read paths behaved correctly and this stayed hidden.
-- RLS policies were not affected either: a policy treats a NULL USING clause
-- as false. The exposure was exactly the definer functions.
--
-- coalesce(..., false) closes it. Behaviour for an actual member is unchanged.
create or replace function public.can_write_event(p_event uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(public.event_role(p_event) in ('owner', 'admin', 'editor'), false);
$$;

create or replace function public.can_admin_event(p_event uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(public.event_role(p_event) in ('owner', 'admin'), false);
$$;

create or replace function public.is_event_owner(p_event uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(public.event_role(p_event) = 'owner', false);
$$;

-- 20260912 revoked these from anon; re-creating them resets that, so restate
-- the grants exactly as that migration left them.
revoke all on function public.can_write_event(uuid) from public, anon;
revoke all on function public.can_admin_event(uuid) from public, anon;
revoke all on function public.is_event_owner(uuid)  from public, anon;
grant execute on function public.can_write_event(uuid) to authenticated;
grant execute on function public.can_admin_event(uuid) to authenticated;
grant execute on function public.is_event_owner(uuid)  to authenticated;

-- ------------------------------------------------------------------
-- 1. The event's transport window
-- ------------------------------------------------------------------
-- Nullable override. Left blank (the normal case) the window is derived from
-- the ceremony dates on `timeline_events`, widened by `transport_buffer_days`
-- at each end so guests can be fetched the day before and dropped the day
-- after. Set both dates to pin it by hand.
alter table public.events
  add column if not exists transport_window_start date,
  add column if not exists transport_window_end   date,
  add column if not exists transport_buffer_days  integer not null default 2;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.events'::regclass
       and conname = 'events_transport_buffer_range'
  ) then
    alter table public.events
      add constraint events_transport_buffer_range
      check (transport_buffer_days between 0 and 30);
  end if;
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.events'::regclass
       and conname = 'events_transport_window_order'
  ) then
    alter table public.events
      add constraint events_transport_window_order
      check (transport_window_start is null
             or transport_window_end is null
             or transport_window_start <= transport_window_end);
  end if;
end $$;

-- ------------------------------------------------------------------
-- 2. Driver working hours
-- ------------------------------------------------------------------
-- One row per driver per day. `end_time` after `start_time` is an ordinary
-- shift; before it is an overnight shift that finishes on the following day
-- (22:00 → 02:00). A full day is 00:00 → 24:00, which Postgres' `time` type
-- accepts. The two being equal would be ambiguous, so it is rejected.
create table if not exists public.driver_shifts (
  id         uuid primary key default gen_random_uuid(),
  event_id   uuid not null references public.events(id) on delete cascade,
  driver_id  uuid not null references public.drivers(driver_id) on delete cascade,
  work_date  date not null,
  start_time time not null default '06:00',
  end_time   time not null default '23:00',
  notes      text,
  created_at timestamptz not null default now(),
  constraint driver_shifts_span check (start_time <> end_time)
);

-- One shift per driver per day keeps the model simple: a split day is entered
-- as the outer hours, and a break is a note.
create unique index if not exists driver_shifts_driver_date_key
  on public.driver_shifts (driver_id, work_date);
create index if not exists driver_shifts_event_date_idx
  on public.driver_shifts (event_id, work_date);

do $rls$
declare t text := 'driver_shifts';
begin
  execute format('alter table public.%I enable row level security', t);
  execute format('drop policy if exists %I on public.%I', t || '_read', t);
  execute format('drop policy if exists %I on public.%I', t || '_insert', t);
  execute format('drop policy if exists %I on public.%I', t || '_update', t);
  execute format('drop policy if exists %I on public.%I', t || '_delete', t);
  execute format(
    'create policy %I on public.%I for select to authenticated using (public.can_read_event(event_id))',
    t || '_read', t);
  execute format(
    'create policy %I on public.%I for insert to authenticated with check (public.can_write_event(event_id))',
    t || '_insert', t);
  execute format(
    'create policy %I on public.%I for update to authenticated using (public.can_write_event(event_id)) with check (public.can_write_event(event_id))',
    t || '_update', t);
  execute format(
    'create policy %I on public.%I for delete to authenticated using (public.can_write_event(event_id))',
    t || '_delete', t);
end
$rls$;

-- ------------------------------------------------------------------
-- 3. Is this driver working at this moment?
-- ------------------------------------------------------------------
-- A driver with no shift rows at all is treated as available around the
-- clock. That is what makes this migration additive: every driver already in
-- the database keeps working exactly as before until someone gives them
-- hours, and only then do the hours start to bite.
create or replace function public.driver_on_duty(p_driver uuid, p_when timestamptz)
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
  select p_when is not null
     and (
       not exists (select 1 from public.driver_shifts s where s.driver_id = p_driver)
       or exists (
         select 1
           from public.driver_shifts s, local l
          where s.driver_id = p_driver
            and (
              -- an ordinary shift on the day itself
              (s.end_time > s.start_time and s.work_date = l.d
               and l.t >= s.start_time and l.t < s.end_time)
              -- an overnight shift, before midnight
              or (s.end_time < s.start_time and s.work_date = l.d
                  and l.t >= s.start_time)
              -- the same overnight shift, after midnight
              or (s.end_time < s.start_time and s.work_date = l.d - 1
                  and l.t < s.end_time)
            )
       )
     );
$$;

-- Does this driver work at all on this calendar day? Used to decide whether a
-- date is bookable, before any particular time has been chosen. An overnight
-- shift begun the day before counts, because a 1 a.m. pickup is still a slot.
create or replace function public.driver_works_on(p_driver uuid, p_date date)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select not exists (select 1 from public.driver_shifts s where s.driver_id = p_driver)
      or exists (
        select 1 from public.driver_shifts s
         where s.driver_id = p_driver
           and (s.work_date = p_date
                or (s.work_date = p_date - 1 and s.end_time < s.start_time))
      );
$$;

-- ------------------------------------------------------------------
-- 4. The bookable window
-- ------------------------------------------------------------------
-- The outer bound a guest may ask within. An explicit override wins; failing
-- that the ceremony dates on `timeline_events`, widened by the buffer; failing
-- that the event's own wedding_date; failing that the fleet's hire dates. All
-- four missing means nothing is known about when this wedding happens, and
-- the window is left open (null, null) rather than locking guests out.
create or replace function public.event_transport_window(p_event uuid)
returns table (window_start date, window_end date, source text)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_ev     public.events%rowtype;
  v_min    date;
  v_max    date;
  v_buffer integer;
begin
  select * into v_ev from public.events where id = p_event;
  if not found then
    return;
  end if;

  v_buffer := coalesce(v_ev.transport_buffer_days, 2);

  if v_ev.transport_window_start is not null and v_ev.transport_window_end is not null then
    window_start := v_ev.transport_window_start;
    window_end   := v_ev.transport_window_end;
    source       := 'override';
    return next;
    return;
  end if;

  select min(t.event_date), max(t.event_date)
    into v_min, v_max
    from public.timeline_events t
   where t.owner_event_id = p_event
     and t.event_date is not null;

  if v_min is not null then
    window_start := v_min - v_buffer;
    window_end   := v_max + v_buffer;
    source       := 'ceremonies';
    return next;
    return;
  end if;

  if v_ev.wedding_date is not null then
    window_start := v_ev.wedding_date - v_buffer;
    window_end   := v_ev.wedding_date + v_buffer;
    source       := 'wedding_date';
    return next;
    return;
  end if;

  select min(fv.hire_start), max(fv.hire_end)
    into v_min, v_max
    from public.fleet_vehicles fv
   where fv.event_id = p_event;

  if v_min is not null and v_max is not null then
    window_start := v_min;
    window_end   := v_max;
    source       := 'fleet';
    return next;
    return;
  end if;

  window_start := null;
  window_end   := null;
  source       := 'unbounded';
  return next;
end;
$$;

-- The days inside that window on which we can genuinely put a guest in a car:
-- an active driver, with a vehicle, whose hire covers the day, and who is
-- rostered to work it. This is the "intersection" the booking rule is built
-- on — a date outside the window OR with no coverage is simply not offered.
--
-- Internal: it takes no permission check because both of its callers
-- (rsvp_ride_request for a guest, admin_transport_coverage for the family)
-- apply their own. Never granted.
create or replace function public.transport_bookable_dates(p_event uuid)
returns table (d date, cars integer)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_start date;
  v_end   date;
begin
  select w.window_start, w.window_end into v_start, v_end
    from public.event_transport_window(p_event) w;

  -- An unbounded window still has to be enumerated over something finite;
  -- fall back to the fleet's hire dates, then to the year ahead.
  if v_start is null or v_end is null then
    select coalesce(v_start, min(fv.hire_start), current_date),
           coalesce(v_end,   max(fv.hire_end),   current_date + 365)
      into v_start, v_end
      from public.fleet_vehicles fv
     where fv.event_id = p_event;
  end if;

  -- Belt and braces: never enumerate more than a year.
  if v_end > v_start + 400 then
    v_end := v_start + 400;
  end if;

  return query
  select g::date, c.n
    from generate_series(v_start, v_end, interval '1 day') g
    cross join lateral (
      select count(*)::integer as n
        from public.drivers dr
        join public.fleet_vehicles fv
          on fv.id = dr.vehicle_id and fv.event_id = dr.event_id
       where dr.event_id = p_event
         and dr.is_active
         and (fv.hire_start is null or fv.hire_start <= g::date)
         and (fv.hire_end   is null or fv.hire_end   >= g::date)
         and public.driver_works_on(dr.driver_id, g::date)
    ) c
   where c.n > 0
   order by 1;
end;
$$;

-- ------------------------------------------------------------------
-- 5. Who could actually take this ride
-- ------------------------------------------------------------------
-- One definition of "available", used by all three callers: auto-dispatch,
-- the guest's availability card, and the validation inside rsvp_ride_request.
-- Before this the rules lived inline in dispatch_ride, so nothing else could
-- ask the question and the guest was told "finding a driver" for a slot that
-- was never going to fill.
--
-- Ordering is left to the caller — dispatch wants nearest-first, the guest's
-- card wants an aggregate. Internal, never granted.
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
     and (fv.hire_start is null or fv.hire_start <= (select ist_date from ride_day))
     and (fv.hire_end   is null or fv.hire_end   >= (select ist_date from ride_day))
     and public.driver_on_duty(d.driver_id, p_when)
     and not exists (
       select 1
         from public.rides r
        where r.driver_id = d.driver_id
          and (p_exclude_ride is null or r.ride_id <> p_exclude_ride)
          and r.status in ('SCHEDULED', 'EN_ROUTE', 'IN_PROGRESS')
          and r.scheduled_time between p_when - interval '90 minutes'
                                   and p_when + interval '90 minutes'
     );
$$;

-- Auto-dispatch, restated on top of transport_supply. The ranking is the one
-- 20260913 introduced and is unchanged:
--   1. a driver whose GPS fix is fresher than 10 minutes, nearest first
--   2. otherwise, whoever has the fewest rides that day
-- What is new is that a driver off shift is no longer a candidate at all.
create or replace function public.dispatch_ride(p_ride_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_ride    public.rides%rowtype;
  v_driver  uuid;
  v_vehicle uuid;
begin
  perform pg_advisory_xact_lock(hashtext('wcd_dispatch'));

  select * into v_ride from public.rides where ride_id = p_ride_id for update;
  if not found then
    return null;
  end if;

  -- Never pull a driver off a ride that is already under way.
  if v_ride.status not in ('PENDING_DISPATCH', 'SCHEDULED') then
    return v_ride.driver_id;
  end if;

  select s.driver_id, s.vehicle_id
    into v_driver, v_vehicle
    from public.transport_supply(v_ride.event_id, v_ride.scheduled_time,
                                 v_ride.party_size, v_ride.pickup_location_id,
                                 v_ride.ride_id) s
   order by s.is_live desc,
            s.distance_m asc nulls last,
            s.rides_that_day asc,
            s.driver_since asc
   limit 1;

  if v_driver is null then
    -- Nobody free. The ride stays visible in the admin dispatch queue.
    update public.rides
       set driver_id = null, vehicle_id = null, status = 'PENDING_DISPATCH'
     where ride_id = p_ride_id;
    return null;
  end if;

  update public.rides
     set driver_id  = v_driver,
         vehicle_id = v_vehicle,
         status     = 'SCHEDULED'
   where ride_id = p_ride_id;

  return v_driver;
end;
$$;

-- ------------------------------------------------------------------
-- 6. Guest-facing: what can I book, and is anyone free?
-- ------------------------------------------------------------------

-- The bounds and the exact days the guest's date picker should offer. Called
-- on load so the form can disable the rest rather than let a guest submit
-- something the server is only going to refuse.
create or replace function public.transport_booking_window(p_token uuid)
returns table (
  window_start   date,
  window_end     date,
  bookable_dates date[],
  time_zone      text
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare v_event uuid;
begin
  select g.event_id into v_event from public.guests g where g.rsvp_token = p_token;
  if v_event is null then
    return;
  end if;

  select w.window_start, w.window_end
    into window_start, window_end
    from public.event_transport_window(v_event) w;

  select coalesce(array_agg(b.d order by b.d), '{}')
    into bookable_dates
    from public.transport_bookable_dates(v_event) b;

  time_zone := 'Asia/Kolkata';
  return next;
end;
$$;

-- "4 cars available near the airport, nearest about 3 km away."
--
-- Deliberately an aggregate. It returns no driver id, name, phone or
-- coordinate, and the distance is rounded to the nearest half-kilometre, so
-- a guest holding an RSVP link cannot use this to watch the fleet move.
-- Anything finer stays behind ride_driver_position, which only answers while
-- that guest's own ride is actually under way.
create or replace function public.transport_nearby_drivers(
  p_token  uuid,
  p_pickup uuid,
  p_when   timestamptz,
  p_party  integer
) returns table (
  available_count integer,
  live_count      integer,
  nearest_km      numeric,
  eta_minutes     integer,
  max_seats       integer,
  fleet_summary   text
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_event   uuid;
  v_when    timestamptz;
  v_party   integer;
  v_nearest double precision;
begin
  select g.event_id, least(greatest(coalesce(p_party, 1), 1), greatest(coalesce(g.invited_count, 1), 1))
    into v_event, v_party
    from public.guests g
   where g.rsvp_token = p_token;

  if v_event is null then
    return;
  end if;

  -- The pickup point must be one of this wedding's own, and an unspecified
  -- time means "right now" so the card can answer before a date is picked.
  if p_pickup is not null
     and not exists (select 1 from public.authorized_locations
                      where id = p_pickup and event_id = v_event) then
    return;
  end if;

  v_when := coalesce(p_when, now());

  with supply as (
    select * from public.transport_supply(v_event, v_when, v_party, p_pickup, null)
  ),
  totals as (
    select count(*)::integer                          as n,
           count(*) filter (where is_live)::integer   as live,
           min(distance_m)                            as nearest,
           max(seats)                                 as seats
      from supply
  ),
  by_model as (
    select string_agg(x.line, ', ' order by x.n desc, x.vehicle_name) as summary
      from (
        select vehicle_name,
               count(*)                                 as n,
               count(*) || ' × ' || vehicle_name        as line
          from supply
         group by vehicle_name
      ) x
  )
  select totals.n, totals.live, totals.nearest, totals.seats, by_model.summary
    into available_count, live_count, v_nearest, max_seats, fleet_summary
    from totals, by_model;

  -- Half-kilometre buckets, and never finer than 0.5 km even for a car in the
  -- same street — the guest wants "one is close", not a fix on the driver.
  nearest_km := case
                  when v_nearest is null then null
                  -- round(x*2)/2 leaves numeric's division scale behind, hence
                  -- the outer round to one decimal: 9.5, not 9.5000000000000000.
                  else round(greatest(round((v_nearest / 1000.0)::numeric * 2, 0) / 2, 0.5), 1)
                end;

  -- 25 km/h is a realistic Kolkata average; the floor stops the card
  -- promising a car in under five minutes.
  eta_minutes := case
                   when nearest_km is null then null
                   else greatest(ceil(nearest_km / 25 * 60)::integer, 5)
                 end;

  available_count := coalesce(available_count, 0);
  live_count      := coalesce(live_count, 0);
  return next;
end;
$$;

-- Request a pickup.
--
-- The 8–16 December 2026 literal that used to live here is gone. The window
-- now comes from the event, and the day must additionally be one we can
-- actually serve — a car on hire with a driver rostered on. Where the day is
-- fine but the hour is not, the error names the hours that are covered, which
-- is the difference between a guest re-picking a time and a guest giving up.
create or replace function public.rsvp_ride_request(
  p_token    uuid,
  p_pickup   uuid,
  p_dropoff  uuid,
  p_when     timestamptz,
  p_party    integer,
  p_ref      text
) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_guest   text;
  v_event   uuid;
  v_invited integer;
  v_open    integer;
  v_party   integer;
  v_ride    uuid;
  v_ws      date;
  v_we      date;
  v_date    date;
  v_hours   text;
  v_on_duty integer;
  v_biggest integer;
begin
  select g.id, g.event_id, coalesce(g.invited_count, 1)
    into v_guest, v_event, v_invited
    from public.guests g
   where g.rsvp_token = p_token;

  if v_guest is null then
    return null;                        -- unknown/retired link
  end if;

  if p_pickup is null or p_dropoff is null or p_pickup = p_dropoff then
    raise exception 'Pick a different pickup and drop-off point';
  end if;

  -- Both points must belong to this guest's own wedding.
  if not exists (select 1 from public.authorized_locations
                  where id = p_pickup and event_id = v_event)
     or not exists (select 1 from public.authorized_locations
                     where id = p_dropoff and event_id = v_event) then
    raise exception 'That pickup or drop-off point is not one we cover';
  end if;

  if p_when is null then
    raise exception 'Please choose when you need the car';
  end if;

  v_date := (p_when at time zone 'Asia/Kolkata')::date;

  -- A guest can never book seats for more people than they were invited for.
  -- Clamped here rather than at the insert, so the availability checks below
  -- look for a car the size we will actually send.
  v_party := least(greatest(coalesce(p_party, 1), 1), greatest(v_invited, 1));

  select w.window_start, w.window_end into v_ws, v_we
    from public.event_transport_window(v_event) w;

  if (v_ws is not null and v_date < v_ws) or (v_we is not null and v_date > v_we) then
    raise exception 'Cabs can only be booked between % and %',
      to_char(coalesce(v_ws, v_date), 'DD Mon YYYY'),
      to_char(coalesce(v_we, v_date), 'DD Mon YYYY');
  end if;

  -- Inside the window, but is there a car and a driver that day?
  if not exists (select 1 from public.transport_bookable_dates(v_event) b where b.d = v_date) then
    raise exception 'We have no car on the road on % — please pick another day',
      to_char(v_date, 'DD Mon');
  end if;

  -- Right day, but nothing free at that hour. Three different things can
  -- cause that and a guest can only act on two of them, so say which it is
  -- rather than falling back on one vague sentence.
  if not exists (
    select 1 from public.transport_supply(v_event, p_when, v_party, p_pickup, null)
  ) then
    -- On-duty cars, ignoring both the seat count and existing bookings.
    select count(*), max(fv.seats)
      into v_on_duty, v_biggest
      from public.drivers dr
      join public.fleet_vehicles fv
        on fv.id = dr.vehicle_id and fv.event_id = dr.event_id
     where dr.event_id = v_event
       and dr.is_active
       and (fv.hire_start is null or fv.hire_start <= v_date)
       and (fv.hire_end   is null or fv.hire_end   >= v_date)
       and public.driver_on_duty(dr.driver_id, p_when);

    if v_on_duty > 0 and v_biggest < v_party then
      raise exception 'The largest car on the road at that time seats %, and you need % — try a different time, or book two cabs',
        v_biggest, v_party;
    end if;

    if v_on_duty > 0 then
      raise exception 'Every car is already booked around that time on % — try a slot about 90 minutes earlier or later',
        to_char(v_date, 'DD Mon');
    end if;

    select string_agg(distinct to_char(s.start_time, 'HH24:MI') || '–' || to_char(s.end_time, 'HH24:MI'), ', ')
      into v_hours
      from public.driver_shifts s
      join public.drivers dr on dr.driver_id = s.driver_id and dr.is_active
     where s.event_id = v_event and s.work_date = v_date;

    if v_hours is not null then
      raise exception 'No driver is on the road at that time. On % ours are driving % (Kolkata time)',
        to_char(v_date, 'DD Mon'), v_hours;
    end if;
    raise exception 'We have no car available at that time on % — please pick another slot',
      to_char(v_date, 'DD Mon');
  end if;

  select count(*) into v_open
    from public.ride_guests rg
    join public.rides r on r.ride_id = rg.ride_id
   where rg.guest_id = v_guest
     and r.status in ('PENDING_DISPATCH', 'SCHEDULED', 'EN_ROUTE', 'IN_PROGRESS');

  if v_open >= 6 then
    raise exception 'You already have 6 cabs booked — please cancel one first';
  end if;

  insert into public.rides (
    event_id, requested_by_guest_id, pickup_location_id, dropoff_location_id,
    scheduled_time, party_size, flight_train_ref, status
  ) values (
    v_event, v_guest, p_pickup, p_dropoff,
    p_when, v_party, nullif(left(coalesce(p_ref, ''), 40), ''), 'PENDING_DISPATCH'
  ) returning ride_id into v_ride;

  insert into public.ride_guests (ride_id, guest_id, event_id, pin)
  values (v_ride, v_guest, v_event, public.gen_ride_pin());

  perform public.dispatch_ride(v_ride);

  return v_ride;
end;
$$;

-- ------------------------------------------------------------------
-- 7. Driver console
-- ------------------------------------------------------------------

-- Does this link still work, and whose is it?
--
-- Without this the console can only find out by having the driver key in a
-- PIN, and a retired or rotated link is indistinguishable from a wrong PIN —
-- which is exactly the dead end that made "the driver page won't open"
-- impossible to diagnose from either end. Returns the driver's own name and
-- nothing else: no phone, no PIN, no event internals.
create or replace function public.driver_link_check(p_token uuid)
returns table (
  driver_name   text,
  vehicle_name  text,
  vehicle_plate text,
  is_active     boolean,
  locked_until  timestamptz
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select d.name, fv.vehicle_name, fv.vehicle_plate, d.is_active,
         case when d.pin_locked_until > now() then d.pin_locked_until end
    from public.drivers d
    left join public.fleet_vehicles fv on fv.id = d.vehicle_id
   where d.driver_token = p_token;
$$;

-- The driver's own roster, so they can see when they are expected on the road
-- without ringing the family to ask.
create or replace function public.driver_my_shifts(p_session uuid)
returns table (work_date date, start_time time, end_time time, notes text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select s.work_date, s.start_time, s.end_time, s.notes
    from public.driver_shifts s
   where s.driver_id = public.driver_from_session(p_session)
     and s.work_date >= (now() at time zone 'Asia/Kolkata')::date - 1
   order by s.work_date
   limit 30;
$$;

-- ------------------------------------------------------------------
-- 8. Admin functions
-- ------------------------------------------------------------------

-- Apply one set of hours across a range of days in a single call — the way
-- rostering actually gets done ("Ravi, 6 a.m. to 11 p.m., the 9th to the
-- 14th"). Idempotent per day: re-running with different hours updates them.
create or replace function public.admin_set_driver_shifts(
  p_driver  uuid,
  p_from    date,
  p_to      date,
  p_start   time,
  p_end     time,
  p_notes   text
) returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_event uuid;
  v_rows  integer;
begin
  select event_id into v_event from public.drivers where driver_id = p_driver;
  if v_event is null or not public.can_write_event(v_event) then
    raise exception 'not authorised';
  end if;
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'Give a start date on or before the end date';
  end if;
  if p_to - p_from > 120 then
    raise exception 'That is more than 120 days — set the hours in shorter runs';
  end if;
  if p_start is null or p_end is null or p_start = p_end then
    raise exception 'Give a start and end time that differ (use 00:00 to 24:00 for a full day)';
  end if;

  insert into public.driver_shifts (event_id, driver_id, work_date, start_time, end_time, notes)
  select v_event, p_driver, g::date, p_start, p_end, nullif(left(coalesce(p_notes, ''), 200), '')
    from generate_series(p_from, p_to, interval '1 day') g
  on conflict (driver_id, work_date) do update
    set start_time = excluded.start_time,
        end_time   = excluded.end_time,
        notes      = excluded.notes;

  get diagnostics v_rows = row_count;
  return v_rows;
end;
$$;

create or replace function public.admin_clear_driver_shifts(
  p_driver uuid, p_from date, p_to date
) returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_event uuid;
  v_rows  integer;
begin
  select event_id into v_event from public.drivers where driver_id = p_driver;
  if v_event is null or not public.can_write_event(v_event) then
    raise exception 'not authorised';
  end if;

  delete from public.driver_shifts
   where driver_id = p_driver
     and (p_from is null or work_date >= p_from)
     and (p_to   is null or work_date <= p_to);

  get diagnostics v_rows = row_count;
  return v_rows;
end;
$$;

-- Pin the booking window by hand, or clear both dates to go back to deriving
-- it from the ceremony dates.
create or replace function public.admin_set_transport_window(
  p_event  uuid,
  p_start  date,
  p_end    date,
  p_buffer integer
) returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.can_write_event(p_event) then
    raise exception 'not authorised';
  end if;
  if p_start is not null and p_end is not null and p_end < p_start then
    raise exception 'The window has to end on or after it starts';
  end if;
  if p_buffer is not null and (p_buffer < 0 or p_buffer > 30) then
    raise exception 'The arrival/departure buffer has to be between 0 and 30 days';
  end if;

  update public.events
     set transport_window_start = p_start,
         transport_window_end   = p_end,
         transport_buffer_days  = coalesce(p_buffer, transport_buffer_days),
         updated_at             = now()
   where id = p_event;

  return found;
end;
$$;

-- What the family sees on the Shifts tab: the window in force, where it came
-- from, and which days inside it actually have a car on the road.
create or replace function public.admin_transport_coverage(p_event uuid)
returns table (
  window_start   date,
  window_end     date,
  window_source  text,
  buffer_days    integer,
  is_override    boolean,
  covered_dates  date[],
  cars_per_date  integer[]
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.can_read_event(p_event) then
    raise exception 'not authorised';
  end if;

  select w.window_start, w.window_end, w.source
    into window_start, window_end, window_source
    from public.event_transport_window(p_event) w;

  select e.transport_buffer_days,
         e.transport_window_start is not null and e.transport_window_end is not null
    into buffer_days, is_override
    from public.events e where e.id = p_event;

  select coalesce(array_agg(b.d order by b.d), '{}'),
         coalesce(array_agg(b.cars order by b.d), '{}')
    into covered_dates, cars_per_date
    from public.transport_bookable_dates(p_event) b;

  return next;
end;
$$;

-- ------------------------------------------------------------------
-- 9. Grants — same posture as 20260912
-- ------------------------------------------------------------------
-- Everything is revoked from `public, anon` first and then granted back only
-- where a signed-out guest or driver genuinely needs it. The helpers the
-- definer functions call between themselves are granted to nobody.

-- Guest-facing (token-gated).
revoke all on function public.transport_booking_window(uuid) from public, anon;
revoke all on function public.transport_nearby_drivers(uuid, uuid, timestamptz, integer) from public, anon;
grant execute on function public.transport_booking_window(uuid) to anon, authenticated;
grant execute on function public.transport_nearby_drivers(uuid, uuid, timestamptz, integer) to anon, authenticated;

-- rsvp_ride_request was replaced above, which resets its grants.
revoke all on function public.rsvp_ride_request(uuid, uuid, uuid, timestamptz, integer, text) from public, anon;
grant execute on function public.rsvp_ride_request(uuid, uuid, uuid, timestamptz, integer, text) to anon, authenticated;

-- Driver-facing (link- and session-gated).
revoke all on function public.driver_link_check(uuid) from public, anon;
revoke all on function public.driver_my_shifts(uuid) from public, anon;
grant execute on function public.driver_link_check(uuid) to anon, authenticated;
grant execute on function public.driver_my_shifts(uuid) to anon, authenticated;

-- Admin (permission-checked inside).
revoke all on function public.admin_set_driver_shifts(uuid, date, date, time, time, text) from public, anon;
revoke all on function public.admin_clear_driver_shifts(uuid, date, date) from public, anon;
revoke all on function public.admin_set_transport_window(uuid, date, date, integer) from public, anon;
revoke all on function public.admin_transport_coverage(uuid) from public, anon;
grant execute on function public.admin_set_driver_shifts(uuid, date, date, time, time, text) to authenticated;
grant execute on function public.admin_clear_driver_shifts(uuid, date, date) to authenticated;
grant execute on function public.admin_set_transport_window(uuid, date, date, integer) to authenticated;
grant execute on function public.admin_transport_coverage(uuid) to authenticated;

-- Internal only. dispatch_ride is re-created above, so its grants are reset
-- here too, exactly as 20260913 left them.
revoke all on function public.dispatch_ride(uuid) from public, anon, authenticated;
revoke all on function public.driver_on_duty(uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.driver_works_on(uuid, date) from public, anon, authenticated;
revoke all on function public.transport_bookable_dates(uuid) from public, anon, authenticated;
revoke all on function public.transport_supply(uuid, timestamptz, integer, uuid, uuid) from public, anon, authenticated;
revoke all on function public.event_transport_window(uuid) from public, anon, authenticated;

-- ------------------------------------------------------------------
-- 10. A starting roster
-- ------------------------------------------------------------------
-- Hours are opt-in — a driver with no rows works around the clock — so this
-- deliberately seeds nothing. Set them from Transport → Shifts, or call
-- admin_set_driver_shifts directly:
--
--   select public.admin_set_driver_shifts(
--     '<driver_id>', date '2026-12-08', date '2026-12-16',
--     time '06:00', time '23:00', null);

commit;

-- Book now or book later, and a queue instead of a refusal
-- ------------------------------------------------------------------
-- The Travel & cab tab is the out-of-station guest's own way of getting from
-- the airport, the railway station or the bus stand to wherever they are
-- staying — and back again, and between any two of the places the family has
-- marked as approved. Until now it could only take a booking it could serve
-- *immediately*: `rsvp_ride_request` looked for a free car at the requested
-- hour and, finding none, raised an exception. A guest whose flight lands at
-- four in the morning read a sentence about there being no car and was left
-- with the telephone.
--
-- Three changes, and nothing else:
--
--   1. **Now, or later.** `p_asap` books for this moment, with the server's own
--      clock deciding what "now" is — a phone at the end of a fourteen-hour
--      flight has its own opinion about the time and about the time zone.
--      Without it the request is scheduled, exactly as before.
--
--   2. **A queue, not a refusal.** No car free is no longer an error. The ride
--      is created `PENDING_DISPATCH` with `queued_at` stamped, it appears in
--      the family's dispatch queue, and `redispatch_due_rides` keeps trying it
--      every minute the Transport tab is open. The guest sees "we're looking"
--      rather than a dead end. What stays a refusal is what a queue could
--      never fix: a booking that is not open, a time in the past, the same
--      point twice.
--
--   3. **A queued request does not wait for ever.** 24 hours after it was
--      queued, `expire_stale_rides()` cancels it as SYSTEM with a reason the
--      family can read, and the guest is told. The same sweep closes a trip
--      nobody ever ended — a driver who forgets to tap *End trip* otherwise
--      leaves a ride `IN_PROGRESS` for ever.
--
-- **Queued is a timestamp, not a status,** for the reason 20260919 spelled out
-- when it refused to make acceptance one. A seventh value in the status CHECK
-- would have to be threaded through `dispatch_ride`'s guard, both ±90-minute
-- conflict lists in `transport_supply`, the open-ride cap, `driver_manifest`'s
-- filter, `rsvp_ride_cancel`'s status list and two colour maps in the app, and
-- exactly one of those is caught by a type checker. `queued_at` is orthogonal
-- to status, so every one of those predicates keeps the meaning it had.
--
-- **There is still no cron on this project.** `expire_stale_rides` is scheduled
-- with `pg_cron` where the extension can be created, and called opportunistically
-- from three paths that are already polled otherwise: the family's dispatch
-- sweep (every 60s while the Transport tab is open), the guest's booking-window
-- poll (every 120s while an invitation is open) and every new booking. A wedding
-- with nobody's browser open for a day has nothing to expire that matters.

begin;

-- ------------------------------------------------------------------
-- 1. Bus stands are a kind of place
-- ------------------------------------------------------------------
-- Guests arrive on inter-state coaches as well as trains, and a bus stand
-- typed OTHER sorts to the bottom of the pickup list under the hotels. No
-- coordinates are seeded for one: `seed_transport_locations` only claims to
-- know where Kolkata's airport and its three big stations are, and a geofence
-- dropped on a guessed spot is worse than no row at all — add them from
-- Transport → Places with coordinates off the map.
-- Found by what it says rather than by what it is called: the original is an
-- inline column check from `create table`, so its name is Postgres's to choose
-- and not this file's to assume.
do $$
declare c text;
begin
  for c in
    select con.conname
      from pg_constraint con
     where con.conrelid = 'public.authorized_locations'::regclass
       and con.contype = 'c'
       and pg_get_constraintdef(con.oid) like '%AIRPORT%'
  loop
    execute format('alter table public.authorized_locations drop constraint %I', c);
  end loop;

  alter table public.authorized_locations
    add constraint authorized_locations_type_check
    check (type in ('AIRPORT', 'STATION', 'BUS_STAND', 'HOTEL', 'VENUE', 'OTHER'));
end $$;

-- A bus stand is somewhere a guest arrives, so it belongs with the airport and
-- the stations at the top of the pickup list rather than underneath the hotels
-- with the unsorted remainder. Same body as 20260913's otherwise.
create or replace function public.transport_locations(p_token uuid)
returns table (
  id uuid, name text, type text,
  lat double precision, lng double precision, radius_meters integer
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select l.id, l.name, l.type, l.lat, l.lng, l.radius_meters
    from public.authorized_locations l
    join public.guests g on g.event_id = l.event_id
   where g.rsvp_token = p_token
   order by
     case l.type when 'AIRPORT' then 1 when 'STATION' then 2 when 'BUS_STAND' then 3
                 when 'VENUE' then 4 when 'HOTEL' then 5 else 6 end,
     l.name;
$$;

-- ------------------------------------------------------------------
-- 2. Columns
-- ------------------------------------------------------------------
alter table public.rides
  -- The guest asked for a car now rather than naming a time. Kept because
  -- `scheduled_time = created_at` is not the same claim: a family dispatcher
  -- raising a ride for the next ten minutes has not made an ASAP booking, and
  -- the driver's runsheet should say which it was.
  add column if not exists is_asap          boolean not null default false,
  -- When this ride went into the queue — i.e. when dispatch last looked and
  -- found nobody. Null the moment a driver is on it. Stamped by the trigger
  -- below rather than by each writer, so no path can forget.
  add column if not exists queued_at        timestamptz,
  -- `queued_at + ride_queue_ttl()`, written alongside it. Not a generated
  -- column: `timestamptz + interval` is STABLE, not IMMUTABLE, so Postgres
  -- will not have it in a generated expression.
  add column if not exists queue_expires_at timestamptz;

comment on column public.rides.queued_at is
  'When dispatch last looked for a car and found none. Null once a driver is assigned; left in place on a cancelled ride so the record shows how long it waited.';
comment on column public.rides.queue_expires_at is
  'queued_at + ride_queue_ttl(). expire_stale_rides() cancels the request at this point.';
comment on column public.rides.is_asap is
  'The guest asked for a car now rather than naming a time.';

-- The sweep's own two queries, and nothing else.
create index if not exists rides_queue_expiry_idx
  on public.rides (queue_expires_at)
  where status = 'PENDING_DISPATCH';

create index if not exists rides_unfinished_idx
  on public.rides (scheduled_time)
  where status in ('SCHEDULED', 'EN_ROUTE', 'IN_PROGRESS');

-- Rides already sitting in the queue have no honest `queued_at`, and
-- `created_at` would be a lie in the one direction that matters: a request
-- raised three days ago would be cancelled by the first sweep that ran. They
-- start their 24 hours from here, the same way 20260919 handled `assigned_at`.
update public.rides
   set queued_at        = now(),
       queue_expires_at = now() + interval '24 hours'
 where status = 'PENDING_DISPATCH'
   and driver_id is null
   and queued_at is null;

-- ------------------------------------------------------------------
-- 3. How long a request waits
-- ------------------------------------------------------------------
-- One place, so the sweep, the stamp and the sentence the guest reads can
-- never disagree about the number.
create or replace function public.ride_queue_ttl()
returns interval
language sql
immutable
set search_path = pg_temp
as $$
  select interval '24 hours';
$$;

-- ------------------------------------------------------------------
-- 4. The lifecycle trigger learns about the queue
-- ------------------------------------------------------------------
-- Same argument 20260918 and 20260919 made for putting cancellation and
-- acceptance here: the Transport tab writes `rides` through the `rides_update`
-- policy directly, so a rule that lives only inside a function is one the app
-- itself walks around. `admin_assign_ride(ride, null)` hands a trip back to
-- auto-dispatch and must re-queue it; a raw assignment must clear the queue.
-- Neither of them says so, and neither of them has to.
--
-- Now fires on INSERT as well, because a ride is *created* queued — every
-- booking starts `PENDING_DISPATCH` with no driver, and `dispatch_ride` only
-- runs afterwards.
create or replace function public.rides_stamp_lifecycle()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    if new.driver_id is null and new.status = 'PENDING_DISPATCH' then
      new.queued_at        := coalesce(new.queued_at, now());
      new.queue_expires_at := new.queued_at + public.ride_queue_ttl();
    end if;
    return new;
  end if;

  -- A new driver has not agreed to anything. This is the clause that cannot be
  -- forgotten: it covers the app's own raw update, a stale browser tab, and
  -- whatever gets written next in a hurry.
  if new.driver_id is distinct from old.driver_id then
    new.accepted_at           := null;
    new.accepted_by_driver_id := null;
    new.assigned_at           := case when new.driver_id is null then null else now() end;
  end if;

  if new.status = 'CANCELLED' and old.status is distinct from 'CANCELLED' then
    -- coalesce throughout: this only ever completes a record somebody else
    -- started. The cancel functions set their own attribution and pass through.
    new.cancelled_at         := coalesce(new.cancelled_at, now());
    new.cancelled_by         := coalesce(
                                  new.cancelled_by,
                                  case when auth.uid() is not null then 'FAMILY' else 'SYSTEM' end);
    new.cancelled_by_user_id := coalesce(new.cancelled_by_user_id, auth.uid());
  end if;

  if new.status <> 'CANCELLED' and old.status = 'CANCELLED' then
    new.cancelled_at         := null;
    new.cancelled_by         := null;
    new.cancelled_by_user_id := null;
    new.cancelled_reason     := null;
  end if;

  -- Somebody is driving it: it is not waiting for anything.
  if new.driver_id is not null then
    new.queued_at        := null;
    new.queue_expires_at := null;

  -- Back in the pool, and the earlier of the two stamps wins. That is the
  -- whole safety property: `redispatch_due_rides` re-writes every queued ride
  -- once a minute, so a rule that let a writer move the stamp forward would
  -- make the deadline unreachable and the request immortal. `least` ignores
  -- nulls, so a ride entering the queue for the first time falls through to
  -- `now()` below.
  elsif new.status = 'PENDING_DISPATCH' then
    new.queued_at        := coalesce(least(old.queued_at, new.queued_at), now());
    new.queue_expires_at := new.queued_at + public.ride_queue_ttl();
  end if;
  -- Deliberately no `else`: a cancelled request keeps the stamps, so the
  -- family can see it waited the full day before anything gave up on it.

  return new;
end;
$$;

drop trigger if exists rides_stamp_lifecycle_trg on public.rides;
create trigger rides_stamp_lifecycle_trg
  before insert or update on public.rides
  for each row execute function public.rides_stamp_lifecycle();

-- ------------------------------------------------------------------
-- 5. Dispatch says so out loud
-- ------------------------------------------------------------------
-- Identical to 20260919's, with the two writes now naming the queue columns
-- as well. The trigger above would get them right on its own; naming them here
-- keeps the function readable by someone who has not read the trigger.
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

  -- An accepted ride is a commitment between a named driver and a guest.
  -- Nothing automatic gets to break it; the family reassigning by hand still
  -- can, and the trigger above clears the acceptance when they do.
  if v_ride.accepted_at is not null
     and v_ride.driver_id is not null
     and v_ride.accepted_by_driver_id is not distinct from v_ride.driver_id then
    return v_ride.driver_id;
  end if;

  -- Never pull a driver off a ride that is already under way.
  if v_ride.status not in ('PENDING_DISPATCH', 'SCHEDULED') then
    return v_ride.driver_id;
  end if;

  -- "As soon as possible" is a rolling instant, not the second the button was
  -- pressed. Without this, a request queued at four in the morning is matched
  -- for ever against four in the morning: `transport_supply` asks
  -- `driver_on_duty(driver, scheduled_time)`, so at nine o'clock it is still
  -- looking for drivers rostered at four and the morning shift is invisible to
  -- it. That is precisely the case the queue was built for.
  --
  -- Only ASAP rides. A guest who booked eleven o'clock and is still waiting at
  -- one has a request we are failing, not a request that now means one o'clock,
  -- and quietly rewriting what they asked for would be worse than failing it.
  -- The deadline does not move either way: that runs from `queued_at`.
  if v_ride.is_asap and v_ride.driver_id is null
     and v_ride.status = 'PENDING_DISPATCH'
     and v_ride.scheduled_time < now() then
    v_ride.scheduled_time := now();
    update public.rides
       set scheduled_time = v_ride.scheduled_time
     where ride_id = p_ride_id;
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
    -- Nobody free. The request waits in the family's dispatch queue, and the
    -- clock on it runs from the first time we looked, not from this one.
    update public.rides
       set driver_id = null, vehicle_id = null, status = 'PENDING_DISPATCH',
           accepted_at = null, accepted_by_driver_id = null, assigned_at = null,
           queued_at        = coalesce(queued_at, now()),
           queue_expires_at = coalesce(queued_at, now()) + public.ride_queue_ttl()
     where ride_id = p_ride_id;
    return null;
  end if;

  update public.rides
     set driver_id             = v_driver,
         vehicle_id            = v_vehicle,
         status                = 'SCHEDULED',
         accepted_at           = null,
         accepted_by_driver_id = null,
         assigned_at           = now(),
         queued_at             = null,
         queue_expires_at      = null
   where ride_id = p_ride_id;

  return v_driver;
end;
$$;

-- ------------------------------------------------------------------
-- 6. The sweep
-- ------------------------------------------------------------------
-- Two different kinds of stuck, cancelled with two different reasons, because
-- "cancelled" with no explanation is the thing the family will be asked about
-- and will not be able to answer.
--
-- `cancelled_by` is set to SYSTEM explicitly rather than left to the trigger:
-- the sweep runs inside whatever call happened to trigger it, and on the
-- family's own dispatch poll `auth.uid()` is *not* null — so the default would
-- quietly blame whichever family member had the tab open.
--
-- Null `p_event` sweeps everything, which is what the scheduled run wants.
-- Internal either way: never granted, same posture as `dispatch_ride`.
create or replace function public.expire_stale_rides(p_event uuid default null)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_total integer := 0;
  v_n     integer;
begin
  -- 1. Waited the full window and no car ever came free.
  update public.rides
     set status           = 'CANCELLED',
         cancelled_at     = now(),
         cancelled_by     = 'SYSTEM',
         cancelled_reason = 'No car came free within '
                            || extract(hour from public.ride_queue_ttl())::text
                            || ' hours of the request'
   where status = 'PENDING_DISPATCH'
     and driver_id is null
     and queue_expires_at is not null
     and queue_expires_at <= now()
     and (p_event is null or event_id = p_event);
  get diagnostics v_n = row_count;
  v_total := v_total + v_n;

  -- 2. Never ended. A trip the driver started and forgot to close stays
  --    IN_PROGRESS for ever and sits on their runsheet; one nobody ever set
  --    off for stays SCHEDULED past a flight that landed yesterday. The clock
  --    is the start time where there is one, because a trip that began four
  --    hours late is still a trip that began.
  update public.rides
     set status           = 'CANCELLED',
         cancelled_at     = now(),
         cancelled_by     = 'SYSTEM',
         cancelled_reason = 'Closed automatically — the trip was never ended'
   where status in ('SCHEDULED', 'EN_ROUTE', 'IN_PROGRESS')
     and coalesce(start_time, scheduled_time) < now() - public.ride_queue_ttl()
     and (p_event is null or event_id = p_event);
  get diagnostics v_n = row_count;
  v_total := v_total + v_n;

  return v_total;
end;
$$;

-- Retrying what is waiting. `redispatch_due_rides` does this and more, but it
-- is permission-checked for a signed-in family member — which is exactly who
-- is not there at two in the morning. This is the part a guest's own poll and
-- the scheduled run can safely drive: it assigns cars, and tells its caller
-- nothing at all.
--
-- Bounded rather than unbounded: the oldest twenty queued rides in one pass, so
-- a poll can never turn into a long transaction however badly a wedding's fleet
-- has been set up. Internal; never granted.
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
       and driver_id is null
       and (p_event is null or event_id = p_event)
     order by queued_at nulls first
     limit 20
  loop
    perform public.dispatch_ride(r.ride_id);
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

-- What the scheduled run does: give up on what has run out of time, then try
-- again on everything that has not.
create or replace function public.transport_housekeeping()
returns integer
language sql
security definer
set search_path = public, pg_temp
as $$
  select public.expire_stale_rides(null) + public.dispatch_queued_rides(null);
$$;

-- ------------------------------------------------------------------
-- 7. Where the sweep is actually called from
-- ------------------------------------------------------------------
-- The family's dispatch poll, every 60 seconds while the Transport tab is
-- open. Same body as 20260919's otherwise.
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

  -- Before, not after: a request that has run out of time should not be handed
  -- a driver one second before it is cancelled.
  perform public.expire_stale_rides(p_event);

  for r in
    select ride_id
      from public.rides
     where event_id = p_event
       and accepted_at is null
       and (status = 'PENDING_DISPATCH'
            or (status = 'SCHEDULED'
                and scheduled_time <= now() + interval '90 minutes'
                and scheduled_time >= now() - interval '30 minutes'))
     order by scheduled_time
  loop
    perform public.dispatch_ride(r.ride_id);
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

-- Scheduled, where the extension can be had. Wrapped in its own block because
-- `create extension pg_cron` needs a superuser and fails on a project where
-- the role running this file is not one — which must not take the migration
-- down with it. The opportunistic calls above and below are what makes that
-- survivable rather than merely tolerable.
do $cron$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    -- Upserts on the job name, so re-running this file re-points the schedule
    -- rather than stacking a second copy of it.
    perform cron.schedule('wcd-expire-stale-rides', '*/15 * * * *',
                          'select public.transport_housekeeping();');
    raise notice 'transport_housekeeping scheduled every 15 minutes via pg_cron';
  else
    raise notice 'pg_cron unavailable — housekeeping runs from the app''s own polls only';
  end if;
exception when others then
  raise notice 'pg_cron not scheduled (%) — housekeeping runs from the app''s own polls only', sqlerrm;
end
$cron$;

-- ------------------------------------------------------------------
-- 8. What the guest's form is told
-- ------------------------------------------------------------------
-- Unchanged in shape and meaning; it is now VOLATILE so it can carry the sweep.
-- Every open invitation polls this every 120 seconds, which is the one
-- heartbeat that exists without anybody in the family having a browser open —
-- and the guest waiting on a queued car is exactly who needs it to have run.
--
-- The sweep is before the `booking_enabled` early return on purpose: a request
-- queued before the family closed booking still has to time out.
create or replace function public.transport_booking_window(p_token uuid)
returns table (
  booking_enabled boolean,
  window_start    date,
  window_end      date,
  bookable_dates  date[],
  time_zone       text
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_event uuid;
  v_today date;
  v_ride  uuid;
begin
  select g.event_id into v_event from public.guests g where g.rsvp_token = p_token;
  if v_event is null then
    return;                             -- unknown/retired link
  end if;

  perform public.expire_stale_rides(v_event);

  -- And try again for anything of this guest's that is still waiting. Their
  -- own rides only: this runs on the anon path, and a poll that re-dispatched
  -- the whole wedding would let one open invitation drive the fleet.
  --
  -- It is what makes the queue work at all on a project with no `pg_cron` and
  -- nobody in the family watching a screen — the guest refreshing their own
  -- page at the airport is the one person guaranteed to be awake.
  for v_ride in
    select r.ride_id
      from public.ride_guests rg
      join public.rides r on r.ride_id = rg.ride_id
      join public.guests g2 on g2.id = rg.guest_id
     where g2.rsvp_token = p_token
       and r.status = 'PENDING_DISPATCH'
       and r.driver_id is null
     order by r.queued_at nulls first
     limit 6
  loop
    perform public.dispatch_ride(v_ride);
  end loop;

  select e.transport_booking_enabled into booking_enabled
    from public.events e where e.id = v_event;
  booking_enabled := coalesce(booking_enabled, false);
  time_zone       := 'Asia/Kolkata';
  bookable_dates  := '{}';

  -- Switched off: say so and stop. No dates, and nothing about the fleet —
  -- there is no form for them to fill in, so there is nothing to tell them.
  if not booking_enabled then
    return next;
    return;
  end if;

  v_today      := (now() at time zone 'Asia/Kolkata')::date;
  window_start := v_today;
  window_end   := v_today + 365;

  select coalesce(array_agg(b.d order by b.d), '{}')
    into bookable_dates
    from public.transport_bookable_dates_between(v_event, window_start, window_end) b;

  return next;
end;
$$;

-- ------------------------------------------------------------------
-- 9. Booking
-- ------------------------------------------------------------------
-- Return type changes from `uuid` to a row, so this is a drop and a create,
-- and the anon grant is restated at the end. The row is the point: the form
-- has to be able to say "you're in the queue, we'll keep trying until 4am"
-- on the submit itself rather than a poll later, and a bare uuid cannot.
--
-- What is gone: the four availability refusals 20260924 added. Every one of
-- them described something a queue answers better — the guest was being told
-- to come back and try a different hour for a car the family could simply
-- assign by hand. What is left refuses only what waiting cannot fix.
-- Both signatures: the six-argument one this replaces, and the seven-argument
-- one a previous run of this file left behind. Dropping only the first makes
-- the file fail the second time it is run, which the migration table's
-- "re-running one is safe" promise does not allow.
drop function if exists public.rsvp_ride_request(uuid, uuid, uuid, timestamptz, integer, text);
drop function if exists public.rsvp_ride_request(uuid, uuid, uuid, timestamptz, integer, text, boolean);

create function public.rsvp_ride_request(
  p_token    uuid,
  p_pickup   uuid,
  p_dropoff  uuid,
  p_when     timestamptz,
  p_party    integer,
  p_ref      text,
  -- Defaulted, so a browser still running the previous bundle keeps working:
  -- six named arguments resolve to this function unchanged.
  p_asap     boolean default false
) returns table (
  ride_id          uuid,
  status           text,
  queued           boolean,
  queue_expires_at timestamptz
)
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
  v_when    timestamptz;
  v_driver  uuid;
begin
  select g.id, g.event_id, coalesce(g.invited_count, 1)
    into v_guest, v_event, v_invited
    from public.guests g
   where g.rsvp_token = p_token;

  if v_guest is null then
    return;                             -- unknown/retired link
  end if;

  -- The switch, checked before anything else. A guest whose page was open when
  -- the family turned it off gets a sentence rather than a silent failure.
  if not coalesce((select e.transport_booking_enabled from public.events e
                    where e.id = v_event), false) then
    raise exception 'Cab booking isn''t open for this wedding — please ask the family to arrange your car';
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

  -- "Now" is the server's now. A phone at the end of a long flight is often
  -- hours out and sometimes in the wrong zone entirely, and the one booking
  -- where that matters most is the one made at the baggage belt.
  if coalesce(p_asap, false) then
    v_when := now();
  else
    v_when := p_when;

    if v_when is null then
      raise exception 'Please choose when you need the car';
    end if;

    -- Fifteen minutes of slack, not zero: the picker is minute-granular and a
    -- phone's clock is its own opinion. Somebody booking "in two minutes"
    -- should not be told they are booking in the past.
    if v_when < now() - interval '15 minutes' then
      raise exception 'That time has already gone — please pick one in the future';
    end if;

    if v_when > now() + interval '365 days' then
      raise exception 'That is more than a year away — please book nearer the time';
    end if;
  end if;

  -- A guest can never book seats for more people than they were invited for.
  v_party := least(greatest(coalesce(p_party, 1), 1), greatest(v_invited, 1));

  -- Housekeeping first, not last: the cap below counts open rides, and a
  -- request that ran out of time yesterday must not be one of them.
  perform public.expire_stale_rides(v_event);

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
    scheduled_time, party_size, flight_train_ref, status, is_asap
  ) values (
    v_event, v_guest, p_pickup, p_dropoff,
    v_when, v_party, nullif(left(coalesce(p_ref, ''), 40), ''), 'PENDING_DISPATCH',
    coalesce(p_asap, false)
  ) returning rides.ride_id into v_ride;

  insert into public.ride_guests (ride_id, guest_id, event_id, pin)
  values (v_ride, v_guest, v_event, public.gen_ride_pin());

  v_driver := public.dispatch_ride(v_ride);

  -- Nobody was free. The family hears about it now rather than finding out
  -- from the dispatch queue whenever somebody next opens the deck — same tag
  -- as the "New cab request" the insert already raised, so the two collapse
  -- into one line in the tray instead of saying it twice.
  if v_driver is null then
    begin
      perform public.push_dispatch(public.push_jobs_family(
        v_event,
        'Cab request waiting — no car free',
        (select coalesce(g.name, 'A guest') from public.guests g where g.id = v_guest)
          || ' · ' || to_char(v_when at time zone 'Asia/Kolkata', 'DD Mon, HH24:MI')
          || case when coalesce(p_asap, false) then ' · asked for one now' else '' end,
        'ride:' || v_ride || ':new'
      ));
    exception when others then
      null;   -- a notification may never take a booking down with it
    end;
  end if;

  return query
  select r.ride_id, r.status, r.queued_at is not null, r.queue_expires_at
    from public.rides r where r.ride_id = v_ride;
end;
$$;

-- ------------------------------------------------------------------
-- 10. What the guest sees about a waiting request
-- ------------------------------------------------------------------
-- Three columns appended, so a drop and a create, and the grant restated.
-- Appended last, as 20260919 did, so an older bundle destructuring by name
-- keeps working.
drop function if exists public.rsvp_transport_lookup(uuid);

create function public.rsvp_transport_lookup(p_token uuid)
returns table (
  ride_id          uuid,
  status           text,
  scheduled_time   timestamptz,
  pickup_name      text,
  dropoff_name     text,
  party_size       integer,
  flight_train_ref text,
  my_pin           text,
  driver_name      text,
  driver_phone     text,
  vehicle_name     text,
  vehicle_plate    text,
  can_track        boolean,
  driver_photo_url text,
  driver_accepted  boolean,
  is_asap          boolean,
  queued_at        timestamptz,
  queue_expires_at timestamptz
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select r.ride_id,
         r.status,
         r.scheduled_time,
         pl.name,
         dl.name,
         r.party_size,
         r.flight_train_ref,
         rg.pin,
         d.name,
         d.phone,
         fv.vehicle_name,
         fv.vehicle_plate,
         r.status in ('EN_ROUTE', 'IN_PROGRESS'),
         d.photo_url,
         (r.accepted_at is not null
          and r.accepted_by_driver_id is not distinct from r.driver_id
          and r.driver_id is not null),
         r.is_asap,
         r.queued_at,
         r.queue_expires_at
    from public.guests g
    join public.ride_guests rg on rg.guest_id = g.id
    join public.rides r        on r.ride_id = rg.ride_id
    left join public.authorized_locations pl on pl.id = r.pickup_location_id
    left join public.authorized_locations dl on dl.id = r.dropoff_location_id
    left join public.drivers d         on d.driver_id = r.driver_id
    left join public.fleet_vehicles fv on fv.id = r.vehicle_id
   where g.rsvp_token = p_token
     and r.status <> 'CANCELLED'
   order by r.scheduled_time;
$$;

-- ------------------------------------------------------------------
-- 11. "Cancelled" is not what happened
-- ------------------------------------------------------------------
-- A request that timed out and a car the family called off are the same status
-- and want entirely different sentences — the first one is ours to apologise
-- for, and the guest needs to know to make their own arrangements. Everything
-- else in this trigger is 20260923's, unchanged.
create or replace function public.rides_push_notify()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_jobs       jsonb := '[]'::jsonb;
  v_when       text;
  v_pickup     text;
  v_driver     text;
  v_old_driver text;
  v_guests     text;
begin
  v_when := to_char(new.scheduled_time at time zone 'Asia/Kolkata', 'DD Mon, HH24:MI');

  select l.name into v_pickup
    from public.authorized_locations l where l.id = new.pickup_location_id;
  select d.name into v_driver
    from public.drivers d where d.driver_id = new.driver_id;
  select string_agg(g.name, ', ' order by g.name) into v_guests
    from public.ride_guests rg
    join public.guests g on g.id = rg.guest_id
   where rg.ride_id = new.ride_id;

  if tg_op = 'INSERT' then
    v_jobs := v_jobs || public.push_jobs_family(
      new.event_id,
      'New cab request',
      coalesce(v_guests, 'A guest') || ' · ' || v_when || coalesce(' · ' || v_pickup, ''),
      'ride:' || new.ride_id || ':new'
    );

  else
    select d.name into v_old_driver
      from public.drivers d where d.driver_id = old.driver_id;

    if new.driver_id is not null and new.driver_id is distinct from old.driver_id then
      v_jobs := v_jobs || public.push_jobs_driver(
        new.driver_id,
        'New trip assigned',
        v_when || coalesce(' · ' || v_pickup, '') || coalesce(' · ' || v_guests, ''),
        'ride:' || new.ride_id || ':new'
      );

      v_jobs := v_jobs || public.push_jobs_ride_guests(
        new.ride_id,
        case when exists (
               select 1 from public.ride_declines dc where dc.ride_id = new.ride_id
             ) then 'You have a new driver' else 'Driver assigned' end,
        coalesce(v_driver, 'A driver') || ' is taking you' || coalesce(' from ' || v_pickup, '') || ' · ' || v_when,
        'ride:' || new.ride_id || ':assigned:' || coalesce(v_driver, '?')
      );
    end if;

    if new.status is distinct from old.status then
      if new.status = 'EN_ROUTE' then
        v_jobs := v_jobs || public.push_jobs_ride_guests(
          new.ride_id,
          'Your driver is on the way',
          coalesce(v_driver, 'Your driver') || ' is coming to '
            || coalesce(v_pickup, 'your pickup point') || '. Have your PIN ready.',
          'ride:' || new.ride_id || ':en-route'
        );

      elsif new.status = 'PENDING_DISPATCH' and old.status in ('SCHEDULED', 'EN_ROUTE') then
        v_jobs := v_jobs || public.push_jobs_ride_guests(
          new.ride_id,
          'We''re finding you another car',
          'Your booking is safe — your driver couldn''t make it, so we''re assigning someone else.',
          'ride:' || new.ride_id || ':redispatch:' || coalesce(v_old_driver, '?')
        );

      elsif new.status = 'CANCELLED'
        and new.cancelled_by = 'SYSTEM'
        and old.status = 'PENDING_DISPATCH' then
        -- Timed out in the queue. Nobody did this to them, which is precisely
        -- why it has to be said plainly — and to the family too, who are the
        -- ones who can still put it right with a telephone call.
        v_jobs := v_jobs || public.push_jobs_ride_guests(
          new.ride_id,
          'We couldn''t find you a car',
          'Your request for ' || v_when || coalesce(' from ' || v_pickup, '')
            || ' has expired. Please book again, or ask the family to arrange one.',
          'ride:' || new.ride_id || ':cancelled'
        );
        v_jobs := v_jobs || public.push_jobs_family(
          new.event_id,
          'A cab request expired unserved',
          coalesce(v_guests, 'A guest') || ' · ' || v_when || coalesce(' · ' || v_pickup, '')
            || ' — no car ever came free.',
          'ride:' || new.ride_id || ':cancelled'
        );

      elsif new.status = 'CANCELLED' then
        v_jobs := v_jobs || public.push_jobs_ride_guests(
          new.ride_id,
          'Your cab was cancelled',
          v_when || coalesce(' · ' || v_pickup, ''),
          'ride:' || new.ride_id || ':cancelled'
        );

        if old.driver_id is not null then
          v_jobs := v_jobs || public.push_jobs_driver(
            old.driver_id,
            'Trip cancelled',
            v_when || coalesce(' · ' || v_pickup, '') || '. You don''t need to go.',
            'ride:' || new.ride_id || ':cancelled'
          );
        end if;
      end if;
    end if;
  end if;

  perform public.push_dispatch(v_jobs);
  return null;

exception when others then
  -- Deliberately total. Whatever went wrong building or queueing a
  -- notification, the ride write that provoked it must still stand.
  return null;
end;
$$;

-- ------------------------------------------------------------------
-- 12. Grants — 20260912's rule throughout
-- ------------------------------------------------------------------
-- Guest-facing, token-gated. Both were dropped above, which took their grants.
revoke all on function public.rsvp_ride_request(uuid, uuid, uuid, timestamptz, integer, text, boolean) from public, anon;
grant execute on function public.rsvp_ride_request(uuid, uuid, uuid, timestamptz, integer, text, boolean) to anon, authenticated;

revoke all on function public.rsvp_transport_lookup(uuid) from public, anon;
grant execute on function public.rsvp_transport_lookup(uuid) to anon, authenticated;

-- Replaced, so grants survived; restated per 20260914's habit.
revoke all on function public.transport_booking_window(uuid) from public, anon;
grant execute on function public.transport_booking_window(uuid) to anon, authenticated;

revoke all on function public.transport_locations(uuid) from public, anon;
grant execute on function public.transport_locations(uuid) to anon, authenticated;

-- Internal: reached only from the other definer functions and the triggers.
revoke all on function public.expire_stale_rides(uuid)      from public, anon, authenticated;
revoke all on function public.dispatch_queued_rides(uuid)  from public, anon, authenticated;
revoke all on function public.transport_housekeeping()     from public, anon, authenticated;
revoke all on function public.dispatch_ride(uuid)       from public, anon, authenticated;
revoke all on function public.rides_stamp_lifecycle()   from public, anon, authenticated;
revoke all on function public.rides_push_notify()       from public, anon, authenticated;
revoke all on function public.ride_queue_ttl()          from public, anon, authenticated;

-- Admin, permission-checked inside.
revoke all on function public.redispatch_due_rides(uuid) from public, anon;
grant execute on function public.redispatch_due_rides(uuid) to authenticated;

commit;

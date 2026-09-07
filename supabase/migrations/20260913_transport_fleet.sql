-- Transport, fleet & live driver tracking
-- ------------------------------------------------------------------
-- Adds a third public surface to the app: a driver console at /drive/<token>,
-- alongside the family Command Deck and the guest RSVP portal.
--
-- Security model, following 20260911_events_auth_permissions exactly: every
-- table below carries `event_id` and is behind Row Level Security keyed on
-- can_read_event / can_write_event, so transport data is scoped to one wedding
-- the same way guests, vendors and rooms are. `is_family_member()` is not used
-- — 20260912 took its grants away and no policy calls it any more.
--
-- Guests and drivers are signed-out callers holding a token, so they reach
-- their own slice only through the SECURITY DEFINER functions at the bottom.
-- Those are the only things granted to `anon`; every admin function is granted
-- to `authenticated` and revoked from `public, anon` per 20260912.

begin;

create extension if not exists pgcrypto;

-- ------------------------------------------------------------------
-- 1. Geofenced pickup / drop-off points
-- ------------------------------------------------------------------
create table if not exists public.authorized_locations (
  id            uuid primary key default gen_random_uuid(),
  event_id      uuid not null references public.events(id) on delete cascade,
  name          text not null,
  lat           double precision not null,
  lng           double precision not null,
  radius_meters integer not null default 250 check (radius_meters between 50 and 5000),
  type          text not null default 'OTHER'
                check (type in ('AIRPORT', 'STATION', 'HOTEL', 'VENUE', 'OTHER')),
  notes         text,
  created_at    timestamptz not null default now()
);

create index if not exists authorized_locations_event_idx
  on public.authorized_locations (event_id);

-- ------------------------------------------------------------------
-- 2. Fleet — the cost-bearing record, mirroring room_bookings
-- ------------------------------------------------------------------
-- Money is tracked on vendors (see the paymentTotals comment in app/page.tsx):
-- a vehicle is hired from a `transport` vendor and links to it, so the cost is
-- counted once on the vendor rather than on both records. total_cost /
-- amount_paid here are the per-vehicle breakdown, exactly as on room_bookings.
create table if not exists public.fleet_vehicles (
  id            uuid primary key default gen_random_uuid(),
  event_id      uuid not null references public.events(id) on delete cascade,
  vendor_id     uuid references public.vendors(id) on delete set null,
  vehicle_name  text not null,
  vehicle_plate text not null,
  seats         integer not null default 4 check (seats between 1 and 60),
  hire_start    date,
  hire_end      date,
  total_cost    numeric,
  amount_paid   numeric not null default 0 check (amount_paid >= 0),
  notes         text,
  created_at    timestamptz not null default now()
);

create unique index if not exists fleet_vehicles_plate_key
  on public.fleet_vehicles (event_id, upper(replace(vehicle_plate, ' ', '')));
create index if not exists fleet_vehicles_event_idx  on public.fleet_vehicles (event_id);
create index if not exists fleet_vehicles_vendor_idx on public.fleet_vehicles (vendor_id);

-- ------------------------------------------------------------------
-- 3. Drivers
-- ------------------------------------------------------------------
-- pin_hash gates the driver console, so it is a real credential and is hashed
-- with crypt(). Contrast ride_guests.pin further down, which is a handshake
-- code the guest is deliberately shown.
create table if not exists public.drivers (
  driver_id           uuid primary key default gen_random_uuid(),
  event_id            uuid not null references public.events(id) on delete cascade,
  name                text not null,
  phone               text,
  vehicle_id          uuid references public.fleet_vehicles(id) on delete set null,
  driver_token        uuid not null default gen_random_uuid(),
  pin_hash            text not null,
  is_active           boolean not null default true,
  total_kms_completed numeric not null default 0,
  failed_pin_attempts integer not null default 0,
  pin_locked_until    timestamptz,
  notes               text,
  created_at          timestamptz not null default now()
);

create unique index if not exists drivers_token_key on public.drivers (driver_token);
create index if not exists drivers_event_idx        on public.drivers (event_id);

-- Latest GPS fix, one row per driver. Split out from `drivers` so the
-- high-frequency upsert doesn't churn the driver row on every ping.
create table if not exists public.driver_locations (
  driver_id    uuid primary key references public.drivers(driver_id) on delete cascade,
  event_id     uuid not null references public.events(id) on delete cascade,
  lat          double precision not null,
  lng          double precision not null,
  heading      double precision,
  speed        double precision,
  last_updated timestamptz not null default now()
);

create index if not exists driver_locations_event_idx on public.driver_locations (event_id);

-- Short-lived session minted by driver_login, so the PIN is never held in the
-- browser or replayed on every call. No RLS policy at all: nothing but the
-- SECURITY DEFINER functions below has any business reading this.
create table if not exists public.driver_sessions (
  session_token uuid primary key default gen_random_uuid(),
  driver_id     uuid not null references public.drivers(driver_id) on delete cascade,
  created_at    timestamptz not null default now(),
  expires_at    timestamptz not null default now() + interval '18 hours'
);

create index if not exists driver_sessions_driver_idx on public.driver_sessions (driver_id);

-- ------------------------------------------------------------------
-- 4. Rides
-- ------------------------------------------------------------------
create table if not exists public.rides (
  ride_id                uuid primary key default gen_random_uuid(),
  event_id               uuid not null references public.events(id) on delete cascade,
  driver_id              uuid references public.drivers(driver_id) on delete set null,
  vehicle_id             uuid references public.fleet_vehicles(id) on delete set null,
  requested_by_guest_id  text references public.guests(id) on delete set null,
  pickup_location_id     uuid references public.authorized_locations(id) on delete restrict,
  dropoff_location_id    uuid references public.authorized_locations(id) on delete restrict,
  scheduled_time         timestamptz not null,
  status                 text not null default 'PENDING_DISPATCH'
                         check (status in ('PENDING_DISPATCH', 'SCHEDULED', 'EN_ROUTE',
                                           'IN_PROGRESS', 'COMPLETED', 'CANCELLED')),
  party_size             integer not null default 1 check (party_size between 1 and 60),
  flight_train_ref       text,
  start_time             timestamptz,
  end_time               timestamptz,
  start_lat              double precision,
  start_lng              double precision,
  end_lat                double precision,
  end_lng                double precision,
  total_duration_minutes integer,
  total_distance_km      numeric,
  override_status        text not null default 'NONE'
                         check (override_status in ('NONE', 'PENDING', 'APPROVED', 'DENIED')),
  override_requested_at  timestamptz,
  override_reason        text,
  notes                  text,
  created_at             timestamptz not null default now()
);

create index if not exists rides_event_idx       on public.rides (event_id);
create index if not exists rides_driver_time_idx on public.rides (driver_id, scheduled_time);
create index if not exists rides_status_idx      on public.rides (event_id, status);
create index if not exists rides_guest_idx       on public.rides (requested_by_guest_id);

-- Guests on a ride, each with their own 4-digit PIN. Entering ANY assigned
-- guest's PIN validates the trip start. Stored in the clear because the guest
-- is shown it on their RSVP page to read out to the driver — a handshake code,
-- not a credential at rest, and reachable only through the definer functions.
create table if not exists public.ride_guests (
  ride_id  uuid not null references public.rides(ride_id) on delete cascade,
  guest_id text not null references public.guests(id) on delete cascade,
  event_id uuid not null references public.events(id) on delete cascade,
  pin      text not null,
  primary key (ride_id, guest_id)
);

create index if not exists ride_guests_guest_idx on public.ride_guests (guest_id);
create index if not exists ride_guests_event_idx on public.ride_guests (event_id);

-- Breadcrumb trail. Append-only, batch-written when the driver device flushes
-- its offline queue.
create table if not exists public.ride_route_points (
  id          bigserial primary key,
  ride_id     uuid not null references public.rides(ride_id) on delete cascade,
  event_id    uuid not null references public.events(id) on delete cascade,
  lat         double precision not null,
  lng         double precision not null,
  recorded_at timestamptz not null default now()
);

create index if not exists ride_route_points_ride_idx
  on public.ride_route_points (ride_id, recorded_at);

-- ------------------------------------------------------------------
-- 5. Row Level Security — event-scoped, same shape as 20260911
-- ------------------------------------------------------------------
do $rls$
declare t text;
begin
  foreach t in array array[
    'authorized_locations', 'fleet_vehicles', 'drivers', 'driver_locations',
    'rides', 'ride_guests', 'ride_route_points'
  ] loop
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
  end loop;
end
$rls$;

-- Session tokens: RLS on, no policy. Only the definer functions touch it.
alter table public.driver_sessions enable row level security;

-- ------------------------------------------------------------------
-- 6. Geo + PIN helpers
-- ------------------------------------------------------------------
-- Great-circle distance in metres. Plain trig on built-ins, so no PostGIS or
-- earthdistance extension has to be installed. least(1, ...) guards asin()
-- against a floating-point argument fractionally above 1.
create or replace function public.haversine_meters(
  lat1 double precision, lng1 double precision,
  lat2 double precision, lng2 double precision
) returns double precision
language sql
immutable
parallel safe
set search_path = pg_catalog, pg_temp
as $$
  select 6371000 * 2 * asin(least(1, sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)
  )));
$$;

create or replace function public.gen_ride_pin()
returns text
language sql
volatile
set search_path = pg_catalog, pg_temp
as $$
  select lpad((floor(random() * 10000))::int::text, 4, '0');
$$;

-- ------------------------------------------------------------------
-- 7. Auto-dispatch
-- ------------------------------------------------------------------
-- Picks the nearest available, un-booked driver for a ride and assigns them.
--
-- Ranking, in order:
--   1. drivers whose GPS fix is fresher than 10 minutes, nearest first
--   2. drivers with a stale or absent fix, fewest rides that day first
--
-- Rule 2 matters: a driver whose phone is off must still get work rather than
-- being silently excluded, and for a ride booked weeks ahead nobody has a
-- meaningful fix yet. Those get re-dispatched by redispatch_due_rides() once
-- they come within 90 minutes, which is when "nearest" starts to mean
-- something.
--
-- An advisory lock serialises dispatch so two simultaneous guest requests
-- cannot both be handed the same driver. At this event's volume the
-- serialisation costs nothing and is far easier to reason about than
-- SKIP LOCKED over the candidate set.
create or replace function public.dispatch_ride(p_ride_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_ride       public.rides%rowtype;
  v_pickup_lat double precision;
  v_pickup_lng double precision;
  v_driver     uuid;
  v_vehicle    uuid;
  v_fresh      constant interval := interval '10 minutes';
  v_buffer     constant interval := interval '90 minutes';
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

  select l.lat, l.lng into v_pickup_lat, v_pickup_lng
    from public.authorized_locations l
   where l.id = v_ride.pickup_location_id;

  select d.driver_id, d.vehicle_id
    into v_driver, v_vehicle
    from public.drivers d
    join public.fleet_vehicles fv on fv.id = d.vehicle_id
    left join public.driver_locations dl on dl.driver_id = d.driver_id
   where d.event_id = v_ride.event_id          -- never borrow another wedding's cars
     and d.is_active
     and fv.seats >= v_ride.party_size
     and (fv.hire_start is null or fv.hire_start <= (v_ride.scheduled_time at time zone 'Asia/Calcutta')::date)
     and (fv.hire_end   is null or fv.hire_end   >= (v_ride.scheduled_time at time zone 'Asia/Calcutta')::date)
     and not exists (
       select 1
         from public.rides r
        where r.driver_id = d.driver_id
          and r.ride_id <> v_ride.ride_id
          and r.status in ('SCHEDULED', 'EN_ROUTE', 'IN_PROGRESS')
          and r.scheduled_time between v_ride.scheduled_time - v_buffer
                                   and v_ride.scheduled_time + v_buffer
     )
   order by
     (dl.driver_id is not null and dl.last_updated > now() - v_fresh) desc,
     case
       when dl.driver_id is not null
        and dl.last_updated > now() - v_fresh
        and v_pickup_lat is not null
       then public.haversine_meters(dl.lat, dl.lng, v_pickup_lat, v_pickup_lng)
     end asc nulls last,
     (select count(*)
        from public.rides r2
       where r2.driver_id = d.driver_id
         and r2.status in ('SCHEDULED', 'EN_ROUTE', 'IN_PROGRESS', 'COMPLETED')
         and (r2.scheduled_time at time zone 'Asia/Calcutta')::date
           = (v_ride.scheduled_time at time zone 'Asia/Calcutta')::date) asc,
     d.created_at asc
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

-- Re-runs dispatch for everything that still needs it: rides nobody was free
-- for, and rides now inside the 90-minute window where a fresh GPS fix makes
-- "nearest" real. Called from the admin Transport tab on load and every 60s
-- while it is open.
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

  for r in
    select ride_id
      from public.rides
     where event_id = p_event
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

-- Admin-triggered single re-dispatch, with the same permission check.
create or replace function public.dispatch_ride_for_event(p_event uuid, p_ride_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.can_write_event(p_event) then
    raise exception 'not authorised';
  end if;
  if not exists (select 1 from public.rides where ride_id = p_ride_id and event_id = p_event) then
    return null;
  end if;
  return public.dispatch_ride(p_ride_id);
end;
$$;

-- ------------------------------------------------------------------
-- 8. Guest-facing functions (anon, resolved by the RSVP token)
-- ------------------------------------------------------------------

-- The pickup/drop-off picker, scoped to the guest's own wedding.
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
     case l.type when 'AIRPORT' then 1 when 'STATION' then 2 when 'VENUE' then 3
                 when 'HOTEL' then 4 else 5 end,
     l.name;
$$;

-- This guest's own rides. Never another guest's, and never the raw driver
-- position — that is gated separately by ride_driver_position below.
create or replace function public.rsvp_transport_lookup(p_token uuid)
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
  can_track        boolean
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
         r.status in ('EN_ROUTE', 'IN_PROGRESS')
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

-- Request a pickup. Creates the ride and immediately auto-dispatches it, so
-- the guest sees a driver, vehicle and PIN without anyone assigning by hand.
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

  if p_when is null
     or p_when < timestamptz '2026-12-08 00:00 Asia/Calcutta'
     or p_when > timestamptz '2026-12-17 00:00 Asia/Calcutta' then
    raise exception 'Pick a time between 8 and 16 December 2026';
  end if;

  select count(*) into v_open
    from public.ride_guests rg
    join public.rides r on r.ride_id = rg.ride_id
   where rg.guest_id = v_guest
     and r.status in ('PENDING_DISPATCH', 'SCHEDULED', 'EN_ROUTE', 'IN_PROGRESS');

  if v_open >= 6 then
    raise exception 'You already have 6 cabs booked — please cancel one first';
  end if;

  -- A guest can never book seats for more people than they were invited for.
  v_party := least(greatest(coalesce(p_party, 1), 1), greatest(v_invited, 1));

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

  -- Only their own ride, and only before the driver has set off.
  update public.rides r
     set status = 'CANCELLED'
   where r.ride_id = p_ride_id
     and r.status in ('PENDING_DISPATCH', 'SCHEDULED')
     and exists (select 1 from public.ride_guests rg
                  where rg.ride_id = r.ride_id and rg.guest_id = v_guest);

  return found;
end;
$$;

-- Live driver position, for the guest waiting at arrivals.
--
-- Deliberately narrow: it answers only while THIS guest's ride is actually
-- under way. Outside that window a guest must not be able to see where a
-- driver is.
create or replace function public.ride_driver_position(p_token uuid, p_ride_id uuid)
returns table (
  lat double precision, lng double precision,
  heading double precision, speed double precision,
  last_updated timestamptz
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select dl.lat, dl.lng, dl.heading, dl.speed, dl.last_updated
    from public.rides r
    join public.ride_guests rg on rg.ride_id = r.ride_id
    join public.guests g       on g.id = rg.guest_id
    join public.driver_locations dl on dl.driver_id = r.driver_id
   where r.ride_id = p_ride_id
     and g.rsvp_token = p_token
     and r.status in ('EN_ROUTE', 'IN_PROGRESS');
$$;

-- ------------------------------------------------------------------
-- 9. Admin functions (authenticated, permission-checked)
-- ------------------------------------------------------------------
-- NOTE on search_path: Supabase installs pgcrypto into the `extensions`
-- schema, so anything calling crypt()/gen_salt() must include it.

create or replace function public.admin_create_driver(
  p_event uuid, p_name text, p_phone text, p_vehicle_id uuid, p_pin text
) returns uuid
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare v_id uuid;
begin
  if not public.can_write_event(p_event) then
    raise exception 'not authorised';
  end if;
  if p_pin is null or p_pin !~ '^\d{4}$' then
    raise exception 'Driver PIN must be exactly 4 digits';
  end if;
  if p_vehicle_id is not null
     and not exists (select 1 from public.fleet_vehicles
                      where id = p_vehicle_id and event_id = p_event) then
    raise exception 'That vehicle belongs to a different event';
  end if;

  insert into public.drivers (event_id, name, phone, vehicle_id, pin_hash)
  values (p_event,
          nullif(left(coalesce(p_name, ''), 80), ''),
          nullif(left(coalesce(p_phone, ''), 20), ''),
          p_vehicle_id,
          crypt(p_pin, gen_salt('bf')))
  returning driver_id into v_id;

  return v_id;
end;
$$;

create or replace function public.admin_set_driver_pin(p_driver_id uuid, p_pin text)
returns boolean
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare v_event uuid;
begin
  select event_id into v_event from public.drivers where driver_id = p_driver_id;
  if v_event is null or not public.can_write_event(v_event) then
    raise exception 'not authorised';
  end if;
  if p_pin is null or p_pin !~ '^\d{4}$' then
    raise exception 'Driver PIN must be exactly 4 digits';
  end if;

  update public.drivers
     set pin_hash = crypt(p_pin, gen_salt('bf')),
         failed_pin_attempts = 0,
         pin_locked_until = null
   where driver_id = p_driver_id;

  return found;
end;
$$;

-- Seeds the transport hubs guests actually arrive at. Idempotent by name, so
-- running it twice adds nothing. Hotels and venues are added from the
-- Transport tab, because `hotels` stores a free-text location, not coordinates.
create or replace function public.seed_transport_locations(p_event uuid)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare v_count integer;
begin
  if not public.can_write_event(p_event) then
    raise exception 'not authorised';
  end if;

  insert into public.authorized_locations (event_id, name, lat, lng, radius_meters, type)
  select p_event, v.name, v.lat, v.lng, v.radius, v.type
    from (values
      ('Netaji Subhas Chandra Bose International Airport (CCU)', 22.65470, 88.44670, 600, 'AIRPORT'),
      ('Howrah Junction',                                        22.58390, 88.34250, 400, 'STATION'),
      ('Sealdah Station',                                        22.56750, 88.37030, 300, 'STATION'),
      ('Kolkata Station (Chitpur)',                              22.60130, 88.37440, 300, 'STATION')
    ) as v(name, lat, lng, radius, type)
   where not exists (
     select 1 from public.authorized_locations al
      where al.event_id = p_event and al.name = v.name
   );

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- ------------------------------------------------------------------
-- 10. Driver console functions (anon, gated by driver_token + PIN)
-- ------------------------------------------------------------------

-- A 4-digit PIN is only 10,000 combinations, so failed attempts are counted
-- and the console locks for 15 minutes after 5 misses.
create or replace function public.driver_login(p_token uuid, p_pin text)
returns uuid
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_driver  public.drivers%rowtype;
  v_session uuid;
begin
  select * into v_driver from public.drivers
   where driver_token = p_token and is_active;

  if not found then
    return null;
  end if;

  if v_driver.pin_locked_until is not null and v_driver.pin_locked_until > now() then
    raise exception 'Too many wrong PINs. Try again in a few minutes.';
  end if;

  if v_driver.pin_hash is null or v_driver.pin_hash <> crypt(p_pin, v_driver.pin_hash) then
    update public.drivers
       set failed_pin_attempts = failed_pin_attempts + 1,
           pin_locked_until = case when failed_pin_attempts + 1 >= 5
                                   then now() + interval '15 minutes' end
     where driver_id = v_driver.driver_id;
    return null;
  end if;

  update public.drivers
     set failed_pin_attempts = 0, pin_locked_until = null
   where driver_id = v_driver.driver_id;

  delete from public.driver_sessions where expires_at < now();

  insert into public.driver_sessions (driver_id)
  values (v_driver.driver_id)
  returning session_token into v_session;

  return v_session;
end;
$$;

-- Internal only — never granted. The definer functions below call it to turn a
-- session token back into a driver.
create or replace function public.driver_from_session(p_session uuid)
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select ds.driver_id
    from public.driver_sessions ds
    join public.drivers d on d.driver_id = ds.driver_id
   where ds.session_token = p_session
     and ds.expires_at > now()
     and d.is_active;
$$;

create or replace function public.driver_me(p_session uuid)
returns table (
  driver_id uuid, name text, phone text,
  vehicle_name text, vehicle_plate text, seats integer,
  total_kms_completed numeric
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select d.driver_id, d.name, d.phone,
         fv.vehicle_name, fv.vehicle_plate, fv.seats,
         d.total_kms_completed
    from public.drivers d
    left join public.fleet_vehicles fv on fv.id = d.vehicle_id
   where d.driver_id = public.driver_from_session(p_session);
$$;

-- The driver's runsheet. Deliberately does NOT include ride PINs — the driver
-- has to be told the PIN by the guest, which is the whole point of the
-- handshake.
create or replace function public.driver_manifest(p_session uuid)
returns table (
  ride_id          uuid,
  status           text,
  scheduled_time   timestamptz,
  pickup_name      text,
  pickup_lat       double precision,
  pickup_lng       double precision,
  pickup_radius    integer,
  dropoff_name     text,
  dropoff_lat      double precision,
  dropoff_lng      double precision,
  dropoff_radius   integer,
  party_size       integer,
  flight_train_ref text,
  guest_names      text,
  guest_phone      text,
  override_status  text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select r.ride_id, r.status, r.scheduled_time,
         pl.name, pl.lat, pl.lng, pl.radius_meters,
         dl.name, dl.lat, dl.lng, dl.radius_meters,
         r.party_size, r.flight_train_ref,
         (select string_agg(g.name, ', ' order by g.name)
            from public.ride_guests rg
            join public.guests g on g.id = rg.guest_id
           where rg.ride_id = r.ride_id),
         (select max(g.contact)
            from public.ride_guests rg
            join public.guests g on g.id = rg.guest_id
           where rg.ride_id = r.ride_id),
         r.override_status
    from public.rides r
    left join public.authorized_locations pl on pl.id = r.pickup_location_id
    left join public.authorized_locations dl on dl.id = r.dropoff_location_id
   where r.driver_id = public.driver_from_session(p_session)
     and r.status in ('SCHEDULED', 'EN_ROUTE', 'IN_PROGRESS')
   order by r.scheduled_time;
$$;

create or replace function public.driver_ping(
  p_session uuid,
  p_lat double precision, p_lng double precision,
  p_heading double precision, p_speed double precision
) returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_driver uuid;
  v_event  uuid;
begin
  v_driver := public.driver_from_session(p_session);
  if v_driver is null or p_lat is null or p_lng is null then
    return false;
  end if;

  select event_id into v_event from public.drivers where driver_id = v_driver;

  insert into public.driver_locations (driver_id, event_id, lat, lng, heading, speed, last_updated)
  values (v_driver, v_event, p_lat, p_lng, p_heading, p_speed, now())
  on conflict (driver_id) do update
    set lat = excluded.lat, lng = excluded.lng,
        heading = excluded.heading, speed = excluded.speed,
        last_updated = excluded.last_updated;

  return true;
end;
$$;

-- Batch insert of the breadcrumb trail, flushed from the device's offline
-- queue. Capped so one call cannot dump an unbounded backlog.
create or replace function public.driver_push_route(
  p_session uuid, p_ride_id uuid, p_points jsonb
) returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_driver uuid;
  v_event  uuid;
  v_rows   integer;
begin
  v_driver := public.driver_from_session(p_session);
  if v_driver is null then
    return 0;
  end if;

  select event_id into v_event from public.rides
   where ride_id = p_ride_id and driver_id = v_driver;
  if v_event is null then
    return 0;
  end if;

  insert into public.ride_route_points (ride_id, event_id, lat, lng, recorded_at)
  select p_ride_id, v_event,
         (x.e->>'lat')::double precision,
         (x.e->>'lng')::double precision,
         coalesce((x.e->>'t')::timestamptz, now())
    from jsonb_array_elements(coalesce(p_points, '[]'::jsonb)) with ordinality as x(e, n)
   where x.e ? 'lat' and x.e ? 'lng' and x.n <= 500;

  get diagnostics v_rows = row_count;
  return v_rows;
end;
$$;

create or replace function public.driver_set_en_route(p_session uuid, p_ride_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare v_driver uuid;
begin
  v_driver := public.driver_from_session(p_session);
  if v_driver is null then
    return false;
  end if;

  update public.rides
     set status = 'EN_ROUTE'
   where ride_id = p_ride_id and driver_id = v_driver and status = 'SCHEDULED';

  return found;
end;
$$;

-- Start the trip. Two gates, both enforced HERE rather than in the browser:
-- the PIN must match one of the guests on this ride, and the driver must be
-- inside the pickup geofence (unless an admin has approved an override).
-- The client runs the same distance check for instant feedback, but a
-- client-only geofence is bypassed by anyone who opens devtools.
create or replace function public.driver_start_trip(
  p_session uuid, p_ride_id uuid, p_pin text,
  p_lat double precision, p_lng double precision
) returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_driver uuid;
  v_ride   public.rides%rowtype;
  v_lat    double precision;
  v_lng    double precision;
  v_radius integer;
begin
  v_driver := public.driver_from_session(p_session);
  if v_driver is null then
    return 'NOT_AUTHORISED';
  end if;

  select * into v_ride from public.rides
   where ride_id = p_ride_id and driver_id = v_driver
     and status in ('SCHEDULED', 'EN_ROUTE')
   for update;

  if not found then
    return 'NOT_FOUND';
  end if;

  if not exists (select 1 from public.ride_guests
                  where ride_id = p_ride_id and pin = p_pin) then
    return 'BAD_PIN';
  end if;

  select l.lat, l.lng, l.radius_meters into v_lat, v_lng, v_radius
    from public.authorized_locations l where l.id = v_ride.pickup_location_id;

  if v_ride.override_status <> 'APPROVED' then
    if p_lat is null or p_lng is null then
      return 'NO_GPS';
    end if;
    if v_lat is null or public.haversine_meters(p_lat, p_lng, v_lat, v_lng) > v_radius then
      return 'OUTSIDE_GEOFENCE';
    end if;
  end if;

  update public.rides
     set status = 'IN_PROGRESS', start_time = now(),
         start_lat = p_lat, start_lng = p_lng
   where ride_id = p_ride_id;

  return 'OK';
end;
$$;

-- End the trip: same geofence rule against the drop-off, then the trip totals
-- are computed from the breadcrumb trail rather than trusted from the device.
create or replace function public.driver_end_trip(
  p_session uuid, p_ride_id uuid,
  p_lat double precision, p_lng double precision
) returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_driver  uuid;
  v_ride    public.rides%rowtype;
  v_lat     double precision;
  v_lng     double precision;
  v_radius  integer;
  v_km      numeric;
  v_minutes integer;
begin
  v_driver := public.driver_from_session(p_session);
  if v_driver is null then
    return 'NOT_AUTHORISED';
  end if;

  select * into v_ride from public.rides
   where ride_id = p_ride_id and driver_id = v_driver and status = 'IN_PROGRESS'
   for update;

  if not found then
    return 'NOT_FOUND';
  end if;

  select l.lat, l.lng, l.radius_meters into v_lat, v_lng, v_radius
    from public.authorized_locations l where l.id = v_ride.dropoff_location_id;

  if v_ride.override_status <> 'APPROVED' then
    if p_lat is null or p_lng is null then
      return 'NO_GPS';
    end if;
    if v_lat is null or public.haversine_meters(p_lat, p_lng, v_lat, v_lng) > v_radius then
      return 'OUTSIDE_GEOFENCE';
    end if;
  end if;

  select coalesce(sum(public.haversine_meters(s.plat, s.plng, s.lat, s.lng)), 0) / 1000.0
    into v_km
    from (
      select lat, lng,
             lag(lat) over (order by recorded_at, id) as plat,
             lag(lng) over (order by recorded_at, id) as plng
        from public.ride_route_points
       where ride_id = p_ride_id
    ) s
   where s.plat is not null;

  v_minutes := greatest(0, (extract(epoch from (now() - coalesce(v_ride.start_time, now())))::int) / 60);

  update public.rides
     set status = 'COMPLETED', end_time = now(),
         end_lat = p_lat, end_lng = p_lng,
         total_distance_km = round(coalesce(v_km, 0), 2),
         total_duration_minutes = v_minutes
   where ride_id = p_ride_id;

  update public.drivers
     set total_kms_completed = total_kms_completed + round(coalesce(v_km, 0), 2)
   where driver_id = v_driver;

  return 'OK';
end;
$$;

create or replace function public.driver_request_override(
  p_session uuid, p_ride_id uuid, p_reason text
) returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare v_driver uuid;
begin
  v_driver := public.driver_from_session(p_session);
  if v_driver is null then
    return false;
  end if;

  update public.rides
     set override_status = 'PENDING',
         override_requested_at = now(),
         override_reason = nullif(left(coalesce(p_reason, ''), 300), '')
   where ride_id = p_ride_id
     and driver_id = v_driver
     and status in ('SCHEDULED', 'EN_ROUTE', 'IN_PROGRESS');

  return found;
end;
$$;

-- ------------------------------------------------------------------
-- 11. Grants
-- ------------------------------------------------------------------
-- Following 20260912: revoke from `public, anon` (Supabase grants EXECUTE to
-- `anon` by name as well as to PUBLIC, so revoking PUBLIC alone leaves the
-- endpoint standing), then grant only where it is needed.

-- The guest portal and the driver console are signed-out callers holding a
-- token. These are the only functions anon gets.
revoke all on function public.transport_locations(uuid) from public, anon;
revoke all on function public.rsvp_transport_lookup(uuid) from public, anon;
revoke all on function public.rsvp_ride_request(uuid, uuid, uuid, timestamptz, integer, text) from public, anon;
revoke all on function public.rsvp_ride_cancel(uuid, uuid) from public, anon;
revoke all on function public.ride_driver_position(uuid, uuid) from public, anon;
revoke all on function public.driver_login(uuid, text) from public, anon;
revoke all on function public.driver_me(uuid) from public, anon;
revoke all on function public.driver_manifest(uuid) from public, anon;
revoke all on function public.driver_ping(uuid, double precision, double precision, double precision, double precision) from public, anon;
revoke all on function public.driver_push_route(uuid, uuid, jsonb) from public, anon;
revoke all on function public.driver_set_en_route(uuid, uuid) from public, anon;
revoke all on function public.driver_start_trip(uuid, uuid, text, double precision, double precision) from public, anon;
revoke all on function public.driver_end_trip(uuid, uuid, double precision, double precision) from public, anon;
revoke all on function public.driver_request_override(uuid, uuid, text) from public, anon;

grant execute on function public.transport_locations(uuid) to anon, authenticated;
grant execute on function public.rsvp_transport_lookup(uuid) to anon, authenticated;
grant execute on function public.rsvp_ride_request(uuid, uuid, uuid, timestamptz, integer, text) to anon, authenticated;
grant execute on function public.rsvp_ride_cancel(uuid, uuid) to anon, authenticated;
grant execute on function public.ride_driver_position(uuid, uuid) to anon, authenticated;
grant execute on function public.driver_login(uuid, text) to anon, authenticated;
grant execute on function public.driver_me(uuid) to anon, authenticated;
grant execute on function public.driver_manifest(uuid) to anon, authenticated;
grant execute on function public.driver_ping(uuid, double precision, double precision, double precision, double precision) to anon, authenticated;
grant execute on function public.driver_push_route(uuid, uuid, jsonb) to anon, authenticated;
grant execute on function public.driver_set_en_route(uuid, uuid) to anon, authenticated;
grant execute on function public.driver_start_trip(uuid, uuid, text, double precision, double precision) to anon, authenticated;
grant execute on function public.driver_end_trip(uuid, uuid, double precision, double precision) to anon, authenticated;
grant execute on function public.driver_request_override(uuid, uuid, text) to anon, authenticated;

-- The Command Deck's own calls. Each refuses a caller without write access;
-- now the endpoint isn't there for anon either.
revoke all on function public.admin_create_driver(uuid, text, text, uuid, text) from public, anon;
revoke all on function public.admin_set_driver_pin(uuid, text) from public, anon;
revoke all on function public.seed_transport_locations(uuid) from public, anon;
revoke all on function public.redispatch_due_rides(uuid) from public, anon;
revoke all on function public.dispatch_ride_for_event(uuid, uuid) from public, anon;

grant execute on function public.admin_create_driver(uuid, text, text, uuid, text) to authenticated;
grant execute on function public.admin_set_driver_pin(uuid, text) to authenticated;
grant execute on function public.seed_transport_locations(uuid) to authenticated;
grant execute on function public.redispatch_due_rides(uuid) to authenticated;
grant execute on function public.dispatch_ride_for_event(uuid, uuid) to authenticated;

-- Internal: policy/helper predicates that no caller should reach directly.
revoke all on function public.dispatch_ride(uuid) from public, anon, authenticated;
revoke all on function public.driver_from_session(uuid) from public, anon, authenticated;
revoke all on function public.gen_ride_pin() from public, anon, authenticated;
revoke all on function public.haversine_meters(double precision, double precision, double precision, double precision) from public, anon;
grant execute on function public.haversine_meters(double precision, double precision, double precision, double precision) to authenticated;

commit;

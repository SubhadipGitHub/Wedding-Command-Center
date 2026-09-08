-- A driver agreeing to a trip, as opposed to merely being given one
-- ------------------------------------------------------------------
-- `SCHEDULED` means the dispatcher picked you. It has never meant you know
-- about it. A driver whose phone is face-down in a pocket is indistinguishable
-- from one already driving to the airport, and the family finds out which it
-- was when the guest telephones from arrivals.
--
-- So: acceptance. The console alerts until the driver taps Accept, the family
-- can see who has and has not, and the guest is told their driver has
-- confirmed rather than merely been named.
--
-- **Acceptance is a timestamp, not a status.** Adding `ACCEPTED` to the status
-- CHECK looks tidier and is a trap — it would have to be threaded through
-- `dispatch_ride`'s guard, *both* ±90-minute conflict lists in
-- `transport_supply`, `rsvp_ride_request`'s open-ride cap, `driver_manifest`'s
-- filter, `rsvp_ride_cancel`'s status list, and two colour/label maps in the
-- app. Of those, exactly one is caught by a type checker. Miss the conflict
-- list and a driver is double-booked with no error; miss the manifest filter
-- and the ride disappears from the driver's own runsheet the instant they
-- accept it; miss `rsvp_ride_cancel` and the guest can no longer cancel at all.
-- A nullable column is orthogonal to status, so none of those predicates
-- change meaning. Status is the axis dispatch reasons about; acceptance is the
-- axis humans reason about.
--
-- **`accepted_by_driver_id` is not decoration.** Acceptance is read everywhere
-- as `accepted_at is not null and accepted_by_driver_id is not distinct from
-- driver_id`. A writer that reassigns a ride and forgets to clear the
-- timestamp therefore reads as *not accepted* — the safe direction — so
-- correctness stops depending on every writer remembering.
--
-- **The gate is deliberately not here.** Refusing En route and Start trip
-- until a ride is accepted lands in 20260920, once every driver's console has
-- the Accept button. Applying it now would leave anyone with an open tab
-- unable to start their next trip and no button to fix it with.

begin;

-- ------------------------------------------------------------------
-- 1. Columns
-- ------------------------------------------------------------------
alter table public.rides
  add column if not exists accepted_at           timestamptz,
  add column if not exists accepted_by_driver_id uuid references public.drivers(driver_id) on delete set null,
  -- When the current driver was put on this ride. `created_at` is the wrong
  -- clock for "how long have they had it?" — a ride re-dispatched twice was
  -- created hours ago and handed over a minute ago.
  add column if not exists assigned_at           timestamptz;

comment on column public.rides.accepted_at is
  'When the assigned driver agreed to this trip. Always read together with accepted_by_driver_id: a reassignment that fails to clear this must read as unaccepted, never as accepted by the wrong person.';

-- Exactly the family's "who has not accepted yet?" query, and nothing else.
create index if not exists rides_awaiting_accept_idx
  on public.rides (event_id, scheduled_time)
  where status = 'SCHEDULED' and accepted_at is null;

-- Existing assignments have no honest assigned_at, and guessing created_at
-- would make every one of them look overdue the moment this lands. Left null;
-- the "hasn't accepted" rule below treats a null as "no answer yet" and falls
-- back to how close the pickup is.
update public.rides
   set assigned_at = now()
 where driver_id is not null
   and assigned_at is null
   and status in ('SCHEDULED', 'EN_ROUTE', 'IN_PROGRESS');

-- ------------------------------------------------------------------
-- 2. The trigger grows a second job
-- ------------------------------------------------------------------
-- 20260918 added `rides_stamp_cancellation` to fill in attribution under
-- PostgREST. The same argument applies to acceptance, and for the same reason:
-- the Transport tab reassigns rides through the `rides_update` policy, so a
-- rule that lives only inside a function is one the app itself walks around.
-- Renamed, because a function called *_cancellation that also resets
-- acceptance is a lie to the next reader.
create or replace function public.rides_stamp_lifecycle()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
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

  return new;
end;
$$;

drop trigger if exists rides_stamp_cancellation_trg on public.rides;
drop trigger if exists rides_stamp_lifecycle_trg    on public.rides;
create trigger rides_stamp_lifecycle_trg
  before update on public.rides
  for each row execute function public.rides_stamp_lifecycle();

-- Only once nothing points at it any more.
drop function if exists public.rides_stamp_cancellation();

-- ------------------------------------------------------------------
-- 3. Dispatch must not undo an acceptance
-- ------------------------------------------------------------------
-- This is the sharp edge of the whole feature. `redispatch_due_rides` sweeps
-- *every* SCHEDULED ride inside 90 minutes back through `dispatch_ride`, and
-- the Transport tab runs it once a minute while it is open. Without the guard
-- below, a driver who accepts a three o'clock pickup is un-accepted at one
-- minute past, alerted again, accepts again, and so on for ever — and once
-- 20260920's gate is on they can never go En route inside the last 90 minutes,
-- which is precisely when it matters.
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
       set driver_id = null, vehicle_id = null, status = 'PENDING_DISPATCH',
           accepted_at = null, accepted_by_driver_id = null, assigned_at = null
     where ride_id = p_ride_id;
    return null;
  end if;

  update public.rides
     set driver_id             = v_driver,
         vehicle_id            = v_vehicle,
         status                = 'SCHEDULED',
         accepted_at           = null,
         accepted_by_driver_id = null,
         assigned_at           = now()
   where ride_id = p_ride_id;

  return v_driver;
end;
$$;

-- Belt and braces on top of the guard above: an accepted ride is not even
-- row-locked once a minute for no reason.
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

-- ------------------------------------------------------------------
-- 4. The driver accepts
-- ------------------------------------------------------------------
-- Does not touch `status`: a ride stays SCHEDULED whether or not it has been
-- agreed to, which is exactly what keeps every predicate in 20260913/20260914
-- meaning what it did.
create or replace function public.driver_accept_ride(p_session uuid, p_ride_id uuid)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_driver uuid;
  v_ride   public.rides%rowtype;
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

  -- Tapping twice, or on two devices, is not an error worth showing anyone.
  if v_ride.accepted_at is not null
     and v_ride.accepted_by_driver_id is not distinct from v_driver then
    return 'ALREADY';
  end if;

  update public.rides
     set accepted_at           = now(),
         accepted_by_driver_id = v_driver,
         assigned_at           = coalesce(assigned_at, now())
   where ride_id = p_ride_id;

  return 'OK';
end;
$$;

-- ------------------------------------------------------------------
-- 5. The driver's runsheet says whether they have accepted
-- ------------------------------------------------------------------
-- Return type gains columns, so this is a drop and create — which takes the
-- grants with it, hence the re-grant at the end. New columns appended last so
-- an older bundle destructuring by name keeps working.
--
-- Returns the *derived* boolean rather than the raw timestamp: the console
-- needs "must I accept this?", and deriving it here means a stale
-- `accepted_at` left by some future writer cannot fool the console into
-- hiding the button.
drop function if exists public.driver_manifest(uuid);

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
  override_status  text,
  accepted         boolean,
  assigned_at      timestamptz,
  cancelled_by     text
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
         r.override_status,
         (r.accepted_at is not null
          and r.accepted_by_driver_id is not distinct from r.driver_id),
         r.assigned_at,
         r.cancelled_by
    from public.rides r
    left join public.authorized_locations pl on pl.id = r.pickup_location_id
    left join public.authorized_locations dl on dl.id = r.dropoff_location_id
   where r.driver_id = public.driver_from_session(p_session)
     and (
       r.status in ('SCHEDULED', 'EN_ROUTE', 'IN_PROGRESS')
       -- A trip called off under the driver, recent enough that they may still
       -- be driving to it. Two hours, then it stops cluttering the runsheet.
       or (r.status = 'CANCELLED' and r.cancelled_at > now() - interval '2 hours')
     )
   order by r.scheduled_time;
$$;

-- ------------------------------------------------------------------
-- 6. The guest is told their driver has confirmed
-- ------------------------------------------------------------------
-- "Ramesh is your driver" and "Ramesh has said he is coming" are different
-- promises, and the guest waiting at arrivals is the one who can tell.
drop function if exists public.rsvp_transport_lookup(uuid);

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
  can_track        boolean,
  driver_photo_url text,
  driver_accepted  boolean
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
          and r.driver_id is not null)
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
-- 7. Grants
-- ------------------------------------------------------------------
-- Both functions above were dropped, which took their grants with them.
revoke all on function public.driver_accept_ride(uuid, uuid) from public, anon;
revoke all on function public.driver_manifest(uuid) from public, anon;
revoke all on function public.rsvp_transport_lookup(uuid) from public, anon;

grant execute on function public.driver_accept_ride(uuid, uuid) to anon, authenticated;
grant execute on function public.driver_manifest(uuid) to anon, authenticated;
grant execute on function public.rsvp_transport_lookup(uuid) to anon, authenticated;

-- Restated after re-creation, per 20260914's habit. `dispatch_ride` is
-- internal: only the other definer functions call it.
revoke all on function public.dispatch_ride(uuid) from public, anon, authenticated;
revoke all on function public.redispatch_due_rides(uuid) from public, anon;
grant execute on function public.redispatch_due_rides(uuid) to authenticated;

revoke all on function public.rides_stamp_lifecycle() from public, anon, authenticated;

commit;

-- Letting a driver hand a trip back, and making acceptance mean something
-- ------------------------------------------------------------------
-- Two halves that have to arrive together.
--
-- **A driver can say no.** Until now their only options were to drive the trip
-- or to silently not turn up, and the second one is what actually happened —
-- discovered by the family when the guest telephoned. A decline releases the
-- ride back into the pool, auto-dispatch finds another car, and the fact that
-- this driver dropped it is recorded either way.
--
-- **Acceptance becomes a gate.** 20260919 added the Accept button and
-- deliberately did not enforce it, so that every console could pick up the new
-- bundle first. This is the other end: En route and Start trip now refuse an
-- unaccepted ride.
--
-- ⚠️ APPLY THIS AFTER THE DRIVERS HAVE SIGNED IN FOR THE DAY, NEVER MID-SHIFT.
-- A console still running the pre-20260919 bundle has no Accept button, so
-- between applying this and that phone reloading, "I'm on my way" simply
-- refuses. The rollback is one statement — re-create driver_set_en_route and
-- driver_start_trip without their `accepted` clauses — and it is worth having
-- written down before you run this.
--
-- **A decline never cancels.** `rsvp_transport_lookup` hides a cancelled ride
-- outright, so cancelling here would make the guest's own booking vanish from
-- their invitation while the family could still see it — a guest at an airport
-- with no car and no evidence they ever booked one. It goes to
-- PENDING_DISPATCH, which is the state the dispatch queue already watches.

begin;

-- ------------------------------------------------------------------
-- 1. A driver who turned this trip down is not offered it again
-- ------------------------------------------------------------------
-- Same eight columns, same order, same types — only the WHERE grows, so this
-- stays a replace and the grants survive. The revoke below is restated anyway,
-- following 20260914's habit: a future drop-and-create would otherwise inherit
-- Postgres's default EXECUTE TO PUBLIC and quietly open an internal dispatch
-- function to anon.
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
     )
     -- A driver who has already turned *this exact trip* down is not a
     -- candidate for it again. Dispatch's ranking is deterministic — same
     -- event, same time, same pickup — and the moment the ride is released the
     -- declining driver stops conflicting with it, so without this the very
     -- next pass hands it straight back and the two trade it until one of them
     -- gives up. Scoped to the ride, never to the driver: refusing one 3 a.m.
     -- airport run must not take somebody out of the pool for everything else.
     --
     -- A null p_exclude_ride is the guest's "is anyone free?" question, which
     -- correctly sees the whole fleet.
     and (p_exclude_ride is null or not exists (
       select 1
         from public.ride_declines dc
        where dc.ride_id = p_exclude_ride
          and dc.driver_id = d.driver_id
     ));
$$;

-- ------------------------------------------------------------------
-- 2. The driver hands it back
-- ------------------------------------------------------------------
-- One function for both "no thanks" and "I can't after all". The effect is
-- identical — release, record, re-dispatch — and which it was is derivable
-- from whether they had accepted. Two names for one behaviour would be two
-- code paths to keep in step for ever.
--
-- On the lock order: the advisory lock is taken FIRST, before the row lock,
-- because that is the order `dispatch_ride` takes them in. Reversing it here
-- would deadlock against a concurrent `redispatch_due_rides` holding the
-- advisory lock and waiting on this very row.
create or replace function public.driver_decline_ride(
  p_session uuid, p_ride_id uuid, p_reason text
) returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_driver uuid;
  v_ride   public.rides%rowtype;
  v_next   uuid;
begin
  v_driver := public.driver_from_session(p_session);
  if v_driver is null then
    return 'NOT_AUTHORISED';
  end if;

  perform pg_advisory_xact_lock(hashtext('wcd_dispatch'));

  select * into v_ride from public.rides
   where ride_id = p_ride_id
     and driver_id = v_driver
     -- Not IN_PROGRESS: the PIN handshake has happened and the guest is in the
     -- car. Ending that journey is a conversation, not a button.
     and status in ('SCHEDULED', 'EN_ROUTE')
   for update;
  if not found then
    return 'NOT_FOUND';
  end if;

  insert into public.ride_declines (ride_id, driver_id, event_id, kind, reason)
  values (p_ride_id, v_driver, v_ride.event_id,
          case when v_ride.accepted_at is not null then 'DROP' else 'DECLINE' end,
          nullif(left(coalesce(p_reason, ''), 300), ''));

  update public.rides
     set driver_id             = null,
         vehicle_id            = null,
         status                = 'PENDING_DISPATCH',
         accepted_at           = null,
         accepted_by_driver_id = null,
         assigned_at           = null
   where ride_id = p_ride_id;

  -- transport_supply now excludes this driver for this ride, so the next pick
  -- cannot be the person who just walked away.
  v_next := public.dispatch_ride(p_ride_id);

  -- The difference matters to a guest standing at arrivals, so it earns its
  -- own return value rather than a bare boolean.
  return case when v_next is null then 'PENDING' else 'OK' end;
end;
$$;

-- ------------------------------------------------------------------
-- 3. The gate
-- ------------------------------------------------------------------
-- Both functions, not just one. `driver_start_trip` accepts a SCHEDULED ride,
-- so gating only `driver_set_en_route` leaves a hole a driver walks straight
-- through by pressing Start trip instead.
--
-- The predicate is the same one every read site uses: stamped *and* still the
-- same driver, so a stale timestamp left by some future writer cannot let an
-- unaccepted ride through.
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
   where ride_id = p_ride_id and driver_id = v_driver and status = 'SCHEDULED'
     and accepted_at is not null
     and accepted_by_driver_id is not distinct from driver_id;

  -- Still boolean, deliberately: widening the return type would mean a drop,
  -- a re-create and a re-grant for a message the console can produce itself by
  -- re-reading the manifest.
  return found;
end;
$$;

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

  -- Checked before the PIN, so a driver who has not accepted is told the
  -- actual problem rather than being sent to ask the guest for a code that was
  -- never going to work. This returns a new *value*, not a new type, so it
  -- stays a replace and the grants survive.
  if v_ride.accepted_at is null
     or v_ride.accepted_by_driver_id is distinct from v_ride.driver_id then
    return 'NOT_ACCEPTED';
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

-- ------------------------------------------------------------------
-- 4. Grants
-- ------------------------------------------------------------------
revoke all on function public.driver_decline_ride(uuid, uuid, text) from public, anon;
grant execute on function public.driver_decline_ride(uuid, uuid, text) to anon, authenticated;

-- Restated after re-creation, per 20260914's habit.
revoke all on function public.driver_set_en_route(uuid, uuid) from public, anon;
revoke all on function public.driver_start_trip(uuid, uuid, text, double precision, double precision) from public, anon;
grant execute on function public.driver_set_en_route(uuid, uuid) to anon, authenticated;
grant execute on function public.driver_start_trip(uuid, uuid, text, double precision, double precision) to anon, authenticated;

-- Internal: only the other definer functions call it.
revoke all on function public.transport_supply(uuid, timestamptz, integer, uuid, uuid)
  from public, anon, authenticated;

commit;

-- Edit a ride that hasn't started
-- ------------------------------------------------------------------
-- Until now a planned ride could be cancelled and planned again, never
-- changed. admin_update_ride changes the trip itself — places, time,
-- length, type, people, flight/train and who is travelling — for a ride
-- still PENDING_DISPATCH or SCHEDULED. Who drives it is left to the actions
-- that already exist (assign by hand, book a car, back to auto).
--
-- Same writers as planning (can_write_transport, 20261027), same checks as
-- admin_create_ride. What happens to the car:
--
--   booked by hand   the car stays. It must have the seats and be hired at
--                    the new time (refused otherwise, in words); the ride
--                    follows whoever drives that car then (car_driver_for).
--   auto-dispatched  when the time, length, a place or the party grows, the
--                    driver stays if they still can: on duty, car hired,
--                    enough seats, car and driver free for the new window.
--                    Otherwise the ride goes back to dispatch, which looks
--                    again at the new time. Any other edit leaves the driver
--                    alone. A ride with no driver yet is dispatched again.
--
-- Guests: the ones taken off go first, then the ride moves, then the new
-- ones are added — so 20261026's overlap triggers check each guest against
-- the window they will actually travel in, and a guest being removed can
-- never block the move. Guests who stay keep their PIN; new ones get one.
--
-- Who is told: when the time or a place changes, the guests ("Your ride has
-- changed") and the driver who keeps it ("Trip changed" — their acceptance
-- is cleared, so they confirm the new time). A driver taken off is told; a
-- driver put on hears it from rides_push_notify as usual. Guests taken off
-- an upcoming ride are told it's cancelled for them. A push that fails never
-- undoes the edit.
--
-- New: admin_update_ride(...). Nothing else changes.
--
-- Safe to re-run.

begin;

create or replace function public.admin_update_ride(
  p_ride_id     uuid,
  p_pickup      uuid,
  p_dropoff     uuid,
  p_when        timestamptz,
  p_party       integer,
  p_guests      text[],
  p_kind        text,
  p_est_minutes integer,
  p_ref         text
) returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v         public.rides%rowtype;
  v_after   public.rides%rowtype;
  v_guests  text[];
  v_old     text[];
  v_removed text[];
  v_added   text[];
  v_g       text;
  v_party   integer;
  v_est     integer;
  v_moved   boolean;
  v_seats   integer;
  v_driver  uuid;
  v_keep    boolean;
  v_redisp  boolean := false;
  v_jobs    jsonb := '[]'::jsonb;
  v_when    text;
  v_pickup  text;
  v_dropoff text;
begin
  -- The lock dispatch and booking a car take: nobody hands this ride or its
  -- car to someone else while it is being changed.
  perform pg_advisory_xact_lock(hashtext('wcd_dispatch'));

  select * into v from public.rides where ride_id = p_ride_id for update;
  if not found then
    raise exception 'That ride no longer exists';
  end if;
  if not public.can_write_transport(v.event_id) then
    raise exception 'not authorised';
  end if;
  if v.status not in ('PENDING_DISPATCH', 'SCHEDULED') then
    raise exception 'Only a ride that hasn''t started can be edited — this one is %',
      case v.status when 'EN_ROUTE' then 'on its way' when 'IN_PROGRESS' then 'under way'
                    when 'COMPLETED' then 'done' else 'cancelled' end;
  end if;

  -- ---- the same checks as admin_create_ride ----
  if p_pickup is null or p_dropoff is null or p_pickup = p_dropoff then
    raise exception 'Pick a different pickup and drop-off point';
  end if;
  if not exists (select 1 from public.authorized_locations where id = p_pickup and event_id = v.event_id)
     or not exists (select 1 from public.authorized_locations where id = p_dropoff and event_id = v.event_id) then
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
  if (select count(*) from public.guests where id = any(v_guests) and event_id = v.event_id)
     <> cardinality(v_guests) then
    raise exception 'One of those guests is not on this wedding';
  end if;

  v_party := least(60, greatest(coalesce(p_party, cardinality(v_guests)), 1));
  v_est   := coalesce(p_est_minutes, v.est_duration_minutes);
  v_moved := p_when <> v.scheduled_time
          or p_pickup  is distinct from v.pickup_location_id
          or p_dropoff is distinct from v.dropoff_location_id;

  select coalesce(array_agg(guest_id), '{}') into v_old from public.ride_guests where ride_id = p_ride_id;
  select coalesce(array_agg(g), '{}') into v_removed from unnest(v_old) g where g <> all (v_guests);
  select coalesce(array_agg(g), '{}') into v_added   from unnest(v_guests) g where g <> all (v_old);

  -- ---- the car ----
  if v.dispatch_mode = 'MANUAL' then
    if v.vehicle_id is not null then
      select fv.seats into v_seats from public.fleet_vehicles fv where fv.id = v.vehicle_id;
      if v_seats < v_party then
        raise exception 'The booked car has % seats — too few for %. Change the car first, then edit the ride.', v_seats, v_party;
      end if;
      if not public.vehicle_available_at(v.vehicle_id, p_when) then
        raise exception 'The booked car is not hired or not available at that time. Change the car first, or pick another time.';
      end if;
      v_driver := public.car_driver_for(v.vehicle_id, p_when);
    else
      v_driver := null;
    end if;
  elsif v.driver_id is not null
        and not v_moved
        and v_est is not distinct from v.est_duration_minutes
        and v_party <= v.party_size then
    -- Nothing that decides the car changed (a flight number, a guest's name
    -- swapped for another): the driver keeps it, whatever the roster now says.
    v_driver := v.driver_id;
  else
    v_keep := v.driver_id is not null and v.vehicle_id is not null
      and public.driver_on_duty(v.driver_id, p_when)
      and public.vehicle_available_at(v.vehicle_id, p_when)
      and coalesce((select fv.seats from public.fleet_vehicles fv where fv.id = v.vehicle_id), 0) >= v_party
      and not exists (
        select 1 from public.rides r
         where (r.driver_id = v.driver_id or r.vehicle_id = v.vehicle_id)
           and r.ride_id <> p_ride_id
           and r.status in ('SCHEDULED', 'EN_ROUTE', 'IN_PROGRESS')
           and r.scheduled_time < p_when + make_interval(mins => coalesce(v_est, 90))
           and r.scheduled_time + make_interval(mins => coalesce(r.est_duration_minutes, 90)) > p_when
      );
    v_driver := case when v_keep then v.driver_id end;
    v_redisp := not coalesce(v_keep, false);
  end if;

  -- ---- tell the guests being taken off, while they are still on it ----
  if cardinality(v_removed) > 0 and v.scheduled_time > now() then
    begin
      v_when := to_char(v.scheduled_time at time zone 'Asia/Kolkata', 'DD Mon, HH24:MI');
      select l.name into v_pickup from public.authorized_locations l where l.id = v.pickup_location_id;
      select v_jobs || coalesce(jsonb_agg(jsonb_build_object(
               'endpoint', s.endpoint,
               'keys',     jsonb_build_object('p256dh', s.p256dh, 'auth', s.auth),
               'title',    'Your cab was cancelled',
               'body',     v_when || coalesce(' · ' || v_pickup, '') || '. The family changed this ride.',
               'url',      '/rsvp/' || g.rsvp_token,
               'tag',      'ride:' || p_ride_id || ':cancelled'
             )), '[]'::jsonb)
        into v_jobs
        from public.push_subscriptions s
        join public.guests g on g.id = s.guest_id
       where s.audience = 'GUEST' and s.guest_id = any(v_removed);
    exception when others then
      null;
    end;
  end if;

  -- ---- 1. off, 2. move, 3. on ----
  delete from public.ride_guests where ride_id = p_ride_id and guest_id = any(v_removed);

  update public.rides
     set pickup_location_id    = p_pickup,
         dropoff_location_id   = p_dropoff,
         scheduled_time        = p_when,
         is_asap               = case when p_when <> v.scheduled_time then false else is_asap end,
         party_size            = v_party,
         est_duration_minutes  = v_est,
         ride_kind             = coalesce(p_kind, ride_kind),
         flight_train_ref      = nullif(left(coalesce(p_ref, ''), 40), ''),
         requested_by_guest_id = case when requested_by_guest_id = any(v_guests)
                                      then requested_by_guest_id else v_guests[1] end,
         driver_id             = v_driver,
         vehicle_id            = case when dispatch_mode = 'MANUAL' or v_driver is not null
                                      then vehicle_id end,
         status                = case when dispatch_mode = 'MANUAL'
                                      then case when vehicle_id is null then 'PENDING_DISPATCH' else 'SCHEDULED' end
                                      when v_driver is null then 'PENDING_DISPATCH'
                                      else status end
   where ride_id = p_ride_id;

  -- The same driver, but a different trip: they confirm it again, and the
  -- unanswered-trip clock starts over. (A new driver is reset by the
  -- lifecycle trigger.)
  if v_moved and v_driver is not null and v_driver = v.driver_id then
    update public.rides
       set accepted_at = null, accepted_by_driver_id = null, assigned_at = now()
     where ride_id = p_ride_id;
  end if;

  foreach v_g in array v_added loop
    insert into public.ride_guests (ride_id, guest_id, event_id, pin)
    values (p_ride_id, v_g, v.event_id, public.gen_ride_pin());
  end loop;

  if v_redisp then
    perform public.dispatch_ride(p_ride_id);
  end if;

  select * into v_after from public.rides where ride_id = p_ride_id;

  -- ---- tell the people still on it ----
  begin
    v_when := to_char(v_after.scheduled_time at time zone 'Asia/Kolkata', 'DD Mon, HH24:MI');
    select l.name into v_pickup  from public.authorized_locations l where l.id = v_after.pickup_location_id;
    select l.name into v_dropoff from public.authorized_locations l where l.id = v_after.dropoff_location_id;

    if v_moved then
      v_jobs := v_jobs || public.push_jobs_ride_guests(
        p_ride_id,
        'Your ride has changed',
        v_when || coalesce(' · ' || v_pickup, '') || coalesce(' → ' || v_dropoff, ''),
        'ride:' || p_ride_id || ':changed'
      );
      if v_after.driver_id is not null and v_after.driver_id = v.driver_id then
        v_jobs := v_jobs || public.push_jobs_driver(
          v_after.driver_id,
          'Trip changed',
          v_when || coalesce(' · ' || v_pickup, '') || coalesce(' → ' || v_dropoff, '') || '. Please confirm it again.',
          'ride:' || p_ride_id || ':changed'
        );
      end if;
    end if;

    if v.driver_id is not null and v_after.driver_id is distinct from v.driver_id then
      v_jobs := v_jobs || public.push_jobs_driver(
        v.driver_id,
        'Trip taken off your list',
        to_char(v.scheduled_time at time zone 'Asia/Kolkata', 'DD Mon, HH24:MI')
          || '. The ride changed and another car is taking it. You don''t need to go.',
        'ride:' || p_ride_id || ':cancelled'
      );
    end if;

    perform public.push_dispatch(v_jobs);
  exception when others then
    null;
  end;

  return v_after.status;
end;
$$;

revoke all on function public.admin_update_ride(uuid, uuid, uuid, timestamptz, integer, text[], text, integer, text) from public, anon;
grant execute on function public.admin_update_ride(uuid, uuid, uuid, timestamptz, integer, text[], text, integer, text) to authenticated;

commit;

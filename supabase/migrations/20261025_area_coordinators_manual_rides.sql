-- Area coordinators, cars booked by hand, and who may delete drivers and rides
-- ------------------------------------------------------------------
-- Three things, each closing a gap the transport board and the sharing
-- screen could not express.
--
-- 1. **Two narrower coordinators.** 'guest_coordinator' looks after guests,
--    hotels and rooms; 'fleet_coordinator' looks after cars, drivers and
--    rides. Both are view-only and see no money, exactly like 'coordinator'
--    (20261011), which stays as the all-areas version. The database enforces
--    the split that separates cleanly:
--
--      can_read_area(event, 'transport')   every member except a guest
--                                          coordinator — cars, drivers,
--                                          shifts, places, rides, positions.
--      can_read_area(event, 'stay')        every member except a fleet
--                                          coordinator — hotels, bookings,
--                                          nights, capacity, assignments.
--
--    `guests` stays readable to both: a ride names the people in it. The
--    remaining tabs (vendors, ceremonies, tasks, messages) are hidden by the
--    deck, the same posture 20261011 took for cost columns. can_see_money and
--    can_write_event list the roles they allow, so neither new role gets
--    money or a single write without either function changing.
--
--    Ride pushes skip guest coordinators; every other family push skips
--    fleet coordinators (push_jobs_family).
--
-- 2. **Rides the family books a car for by hand.** `rides.dispatch_mode`:
--
--      'AUTO'    everything until now — dispatch picks a driver.
--      'MANUAL'  the family picks a *car*; the ride goes to whichever driver
--                drives that car (car_driver_for). With no driver on the car
--                the ride holds the car alone and the family marks it done
--                (admin_complete_ride). Attach a driver to the car later and
--                its upcoming manual rides follow (drivers_follow_car_trg).
--                A manual ride is never queued, dispatched or expired by the
--                queue sweep; it is still closed by the "never ended" sweep.
--
--    Auto-dispatch now also refuses a car that an overlapping ride already
--    holds (transport_supply), so a car booked by hand with no driver yet
--    cannot be handed to someone else at the same time.
--
-- 3. **Deletes.** Drivers and rides were deletable by any editor through RLS
--    (20260913), though the deck never offered it. Now only the owner and
--    admins, and a ride only while it is not under way (cancel it first).
--      * a deleted driver's upcoming auto rides go back to dispatch, and
--        their manual rides go to the car's next driver (or wait on the car);
--        trips under way and past rides lose the driver — the family's call;
--      * a deleted ride that had not happened yet tells its guests and driver;
--      * a deleted car takes its upcoming manual rides back to "needs a car".
--
-- New: rides.dispatch_mode; can_read_area, car_driver_for, rides_follow_car,
-- admin_assign_vehicle, admin_complete_ride; three triggers.
-- Replaced (bodies as live on 2026-12-05, plus the change named in each):
-- dispatch_ride, redispatch_due_rides, dispatch_queued_rides,
-- expire_stale_rides, rides_stamp_lifecycle, transport_supply,
-- admin_assign_ride, admin_create_ride (new signature), rides_push_notify,
-- push_jobs_family, invite_to_event, event_members_list,
-- driver_positions_topic_readable.
--
-- Not destructive: one defaulted column, and policies that admit fewer rows.
--
-- Safe to re-run.

begin;

-- ==================================================================
-- 1. Roles
-- ==================================================================
alter table public.event_members     drop constraint if exists event_members_role_check;
alter table public.event_members     add  constraint event_members_role_check
  check (role in ('owner', 'admin', 'editor', 'coordinator', 'guest_coordinator', 'fleet_coordinator', 'viewer'));

alter table public.event_invitations drop constraint if exists event_invitations_role_check;
alter table public.event_invitations add  constraint event_invitations_role_check
  check (role in ('admin', 'editor', 'coordinator', 'guest_coordinator', 'fleet_coordinator', 'viewer'));

create or replace function public.can_read_area(p_event uuid, p_area text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(
    case p_area
      when 'transport' then r.role <> 'guest_coordinator'
      when 'stay'      then r.role <> 'fleet_coordinator'
      else r.role is not null
    end, false)
  from (select public.event_role(p_event) as role) r;
$$;

revoke all on function public.can_read_area(uuid, text) from public, anon;
grant execute on function public.can_read_area(uuid, text) to authenticated;

create or replace function public.invite_to_event(
  p_event uuid,
  p_email text,
  p_role  text default 'viewer'
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_user  uuid;
begin
  if not public.can_admin_event(p_event) then
    raise exception 'Only an admin or the owner can share this event';
  end if;
  if p_role not in ('admin', 'editor', 'coordinator', 'guest_coordinator', 'fleet_coordinator', 'viewer') then
    raise exception 'Role must be admin, editor, a coordinator or viewer';
  end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'That does not look like an email address';
  end if;

  select u.id into v_user from auth.users u where lower(u.email) = v_email order by u.created_at limit 1;

  if v_user is not null then
    if exists (select 1 from public.event_members m where m.event_id = p_event and m.user_id = v_user) then
      update public.event_members
         set role = p_role
       where event_id = p_event
         and user_id = v_user
         and role <> 'owner';
      return jsonb_build_object('status', 'updated', 'email', v_email);
    end if;

    insert into public.event_members (event_id, user_id, role, invited_by)
    values (p_event, v_user, p_role, auth.uid());
    return jsonb_build_object('status', 'added', 'email', v_email);
  end if;

  insert into public.event_invitations (event_id, email, role, invited_by)
  values (p_event, v_email, p_role, auth.uid())
  on conflict (event_id, lower(email)) where accepted_at is null
  do update set role = excluded.role, invited_by = excluded.invited_by, created_at = now();

  return jsonb_build_object('status', 'invited', 'email', v_email);
end;
$$;

revoke all on function public.invite_to_event(uuid, text, text) from public, anon;
grant execute on function public.invite_to_event(uuid, text, text) to authenticated;

create or replace function public.event_members_list(p_event uuid)
returns table (
  user_id      uuid,
  email        text,
  display_name text,
  role         text,
  created_at   timestamptz,
  is_you       boolean
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select m.user_id,
         u.email::text,
         coalesce(nullif(btrim(u.raw_user_meta_data ->> 'display_name'), ''),
                  nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''),
                  nullif(btrim(u.raw_user_meta_data ->> 'name'), '')),
         m.role,
         m.created_at,
         m.user_id = auth.uid()
  from public.event_members m
  join auth.users u on u.id = m.user_id
  where m.event_id = p_event
    and public.can_read_event(p_event)
  order by case m.role when 'owner' then 0 when 'admin' then 1 when 'editor' then 2
                       when 'coordinator' then 3 when 'guest_coordinator' then 4
                       when 'fleet_coordinator' then 5 else 6 end,
           u.email;
$$;

revoke all on function public.event_members_list(uuid) from public, anon;
grant execute on function public.event_members_list(uuid) to authenticated;

-- ==================================================================
-- 2. Who reads which area
-- ==================================================================
do $$
declare t text;
begin
  foreach t in array array[
    'authorized_locations', 'fleet_vehicles', 'drivers', 'driver_locations', 'driver_shifts',
    'rides', 'ride_guests', 'ride_route_points', 'ride_declines'
  ] loop
    execute format('drop policy if exists %I on public.%I', t || '_read', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using (public.can_read_area(event_id, %L))',
      t || '_read', t, 'transport');
  end loop;

  foreach t in array array[
    'hotels', 'room_bookings', 'room_assignments', 'room_booking_nights', 'room_slot_capacity'
  ] loop
    execute format('drop policy if exists %I on public.%I', t || '_read', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using (public.can_read_area(event_id, %L))',
      t || '_read', t, 'stay');
  end loop;
end $$;

-- The live driver-position channel is transport too.
create or replace function public.driver_positions_topic_readable(p_topic text)
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_event uuid;
begin
  if p_topic is null or p_topic not like 'drivers-live:%' then
    return false;
  end if;
  begin
    v_event := substr(p_topic, length('drivers-live:') + 1)::uuid;
  exception when others then
    return false;
  end;
  return public.can_read_area(v_event, 'transport');
end;
$$;

revoke all on function public.driver_positions_topic_readable(text) from public, anon;
grant execute on function public.driver_positions_topic_readable(text) to authenticated;

-- Ride pushes are the fleet's business; everything else is not.
create or replace function public.push_jobs_family(
  p_event uuid, p_title text, p_body text, p_tag text
) returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'endpoint', s.endpoint,
           'keys',     jsonb_build_object('p256dh', s.p256dh, 'auth', s.auth),
           'title',    p_title,
           'body',     p_body,
           'url',      '/',
           'tag',      p_tag
         )), '[]'::jsonb)
    from public.push_subscriptions s
    join public.event_members m on m.user_id = s.user_id and m.event_id = s.event_id
   where s.audience = 'FAMILY' and s.event_id = p_event
     and public.member_wants(p_event, s.user_id, p_tag)
     and m.role <> case when coalesce(p_tag, '') like 'ride:%'
                        then 'guest_coordinator' else 'fleet_coordinator' end;
$$;
revoke all on function public.push_jobs_family(uuid, text, text, text) from public, anon, authenticated;

-- ==================================================================
-- 3. Who deletes drivers and rides
-- ==================================================================
drop policy if exists drivers_delete on public.drivers;
create policy drivers_delete on public.drivers
  for delete to authenticated
  using (public.can_admin_event(event_id));

drop policy if exists rides_delete on public.rides;
create policy rides_delete on public.rides
  for delete to authenticated
  using (public.can_admin_event(event_id) and status not in ('EN_ROUTE', 'IN_PROGRESS'));

-- ==================================================================
-- 4. Manual rides
-- ==================================================================
alter table public.rides add column if not exists dispatch_mode text not null default 'AUTO';

do $$
begin
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.rides'::regclass
                    and conname = 'rides_dispatch_mode_check') then
    alter table public.rides add constraint rides_dispatch_mode_check
      check (dispatch_mode in ('AUTO', 'MANUAL'));
  end if;
end $$;

comment on column public.rides.dispatch_mode is
  'AUTO: dispatch picks the driver. MANUAL: the family picked the car (vehicle_id) and the ride follows whoever drives it; never queued or auto-dispatched.';

-- The car-overlap checks below look rides up by car.
create index if not exists rides_vehicle_time_idx on public.rides (vehicle_id, scheduled_time);

-- Who drives this car at that time: an active driver attached to it, on duty
-- first, longest-serving next. Null when nobody drives it. `p_exclude` is the
-- driver being deleted, whose row is still there while the delete runs.
create or replace function public.car_driver_for(
  p_vehicle uuid, p_when timestamptz, p_exclude uuid default null
) returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select d.driver_id
    from public.drivers d
   where d.vehicle_id = p_vehicle
     and d.is_active
     and (p_exclude is null or d.driver_id <> p_exclude)
   order by (p_when is not null and public.driver_on_duty(d.driver_id, p_when)) desc,
            d.created_at asc
   limit 1;
$$;

-- Re-point every upcoming manual ride on a car at whoever drives it now.
-- A ride under way is never touched. The lifecycle trigger clears an
-- acceptance and rides_push_notify tells the new driver and the guests.
create or replace function public.rides_follow_car(p_vehicle uuid, p_exclude uuid default null)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  r       record;
  v_new   uuid;
  v_count integer := 0;
begin
  if p_vehicle is null then
    return 0;
  end if;
  for r in
    select ride_id, driver_id, scheduled_time
      from public.rides
     where vehicle_id = p_vehicle
       and dispatch_mode = 'MANUAL'
       and status = 'SCHEDULED'
  loop
    v_new := public.car_driver_for(p_vehicle, r.scheduled_time, p_exclude);
    if v_new is distinct from r.driver_id then
      update public.rides set driver_id = v_new where ride_id = r.ride_id;
      v_count := v_count + 1;
    end if;
  end loop;
  return v_count;
end;
$$;

-- Lifecycle: identical to 20260925's except that a MANUAL ride is never put
-- in the queue — it is waiting for the family, not for dispatch, and the
-- 24-hour expiry must not cancel it.
create or replace function public.rides_stamp_lifecycle()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    if new.driver_id is null and new.status = 'PENDING_DISPATCH' and new.dispatch_mode = 'AUTO' then
      new.queued_at        := coalesce(new.queued_at, now());
      new.queue_expires_at := new.queued_at + public.ride_queue_ttl();
    end if;
    return new;
  end if;

  if new.driver_id is distinct from old.driver_id then
    new.accepted_at           := null;
    new.accepted_by_driver_id := null;
    new.assigned_at           := case when new.driver_id is null then null else now() end;
  end if;

  if new.status = 'CANCELLED' and old.status is distinct from 'CANCELLED' then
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

  -- Somebody is driving it, or the family is choosing its car: either way it
  -- is not waiting in the dispatch queue.
  if new.driver_id is not null or new.dispatch_mode = 'MANUAL' then
    new.queued_at        := null;
    new.queue_expires_at := null;
  elsif new.status = 'PENDING_DISPATCH' then
    new.queued_at        := coalesce(least(old.queued_at, new.queued_at), now());
    new.queue_expires_at := new.queued_at + public.ride_queue_ttl();
  end if;

  return new;
end;
$$;

-- Dispatch: 20260925's, plus the early return for MANUAL. Every automatic
-- path (guest booking, family dispatch poll, queue sweep, cron, the deck's
-- "re-dispatch" button) goes through here, so this one line covers them all.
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

  if v_ride.dispatch_mode = 'MANUAL' then
    return v_ride.driver_id;
  end if;

  if v_ride.accepted_at is not null
     and v_ride.driver_id is not null
     and v_ride.accepted_by_driver_id is not distinct from v_ride.driver_id then
    return v_ride.driver_id;
  end if;

  if v_ride.status not in ('PENDING_DISPATCH', 'SCHEDULED') then
    return v_ride.driver_id;
  end if;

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

-- The sweeps leave manual rides alone. Bodies otherwise 20260925's.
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
  update public.rides
     set status           = 'CANCELLED',
         cancelled_at     = now(),
         cancelled_by     = 'SYSTEM',
         cancelled_reason = 'No car came free within '
                            || extract(hour from public.ride_queue_ttl())::text
                            || ' hours of the request'
   where status = 'PENDING_DISPATCH'
     and dispatch_mode = 'AUTO'
     and driver_id is null
     and queue_expires_at is not null
     and queue_expires_at <= now()
     and (p_event is null or event_id = p_event);
  get diagnostics v_n = row_count;
  v_total := v_total + v_n;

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
    perform public.dispatch_ride(r.ride_id);
    v_count := v_count + 1;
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
    perform public.dispatch_ride(r.ride_id);
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

-- Supply: 20261007's, with the overlap now matching the car as well as the
-- driver. One car is one car — whether two drivers share it on shifts or a
-- manual ride holds it with nobody driving yet.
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
        where (r.driver_id = d.driver_id or r.vehicle_id = d.vehicle_id)
          and (p_exclude_ride is null or r.ride_id <> p_exclude_ride)
          and r.status in ('SCHEDULED', 'EN_ROUTE', 'IN_PROGRESS')
          and r.scheduled_time < t.ends
          and r.scheduled_time + make_interval(mins => coalesce(r.est_duration_minutes, 90)) > t.starts
     )
     and (p_exclude_ride is null or not exists (
       select 1
         from public.ride_declines dc
        where dc.ride_id = p_exclude_ride
          and dc.driver_id = d.driver_id
     ));
$$;

-- The family books a car. Refusals come back as codes the deck words; the
-- checks are the ones the deck shows beside each car, made again here so a
-- stale tab cannot double-book. Null hands the ride back to "needs a car".
create or replace function public.admin_assign_vehicle(p_ride_id uuid, p_vehicle uuid)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_ride   public.rides%rowtype;
  v_seats  integer;
  v_driver uuid;
begin
  perform pg_advisory_xact_lock(hashtext('wcd_dispatch'));

  select * into v_ride from public.rides where ride_id = p_ride_id for update;
  if not found then
    return 'NOT_FOUND';
  end if;
  if not public.can_write_event(v_ride.event_id) then
    raise exception 'not authorised';
  end if;
  if v_ride.status in ('EN_ROUTE', 'IN_PROGRESS') then
    return 'UNDER_WAY';
  end if;
  if v_ride.status in ('COMPLETED', 'CANCELLED') then
    return 'CLOSED';
  end if;

  if p_vehicle is null then
    update public.rides
       set dispatch_mode = 'MANUAL', vehicle_id = null, driver_id = null,
           status = 'PENDING_DISPATCH'
     where ride_id = p_ride_id;
    return 'OK';
  end if;

  select fv.seats into v_seats
    from public.fleet_vehicles fv
   where fv.id = p_vehicle and fv.event_id = v_ride.event_id;
  if not found then
    return 'VEHICLE_NOT_IN_EVENT';
  end if;
  if v_seats < v_ride.party_size then
    return 'TOO_SMALL';
  end if;
  if not public.vehicle_available_at(p_vehicle, v_ride.scheduled_time) then
    return 'CAR_UNAVAILABLE';
  end if;
  if exists (
    select 1
      from public.rides r
     where r.vehicle_id = p_vehicle
       and r.ride_id <> p_ride_id
       and r.status in ('SCHEDULED', 'EN_ROUTE', 'IN_PROGRESS')
       and r.scheduled_time < v_ride.scheduled_time
                              + make_interval(mins => coalesce(v_ride.est_duration_minutes, 90))
       and r.scheduled_time + make_interval(mins => coalesce(r.est_duration_minutes, 90))
           > v_ride.scheduled_time
  ) then
    return 'CAR_BUSY';
  end if;

  v_driver := public.car_driver_for(p_vehicle, v_ride.scheduled_time);

  update public.rides
     set dispatch_mode = 'MANUAL',
         vehicle_id    = p_vehicle,
         driver_id     = v_driver,
         status        = 'SCHEDULED'
   where ride_id = p_ride_id;

  return 'OK';
end;
$$;

-- A car with nobody driving it in the app cannot be started or ended from
-- the driver console, so the family closes it.
create or replace function public.admin_complete_ride(p_ride_id uuid)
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
     set status     = 'COMPLETED',
         start_time = coalesce(start_time, scheduled_time),
         end_time   = now()
   where ride_id = p_ride_id
     and dispatch_mode = 'MANUAL'
     and driver_id is null
     and status = 'SCHEDULED';

  return found;
end;
$$;

-- Hand-assigning a driver: 20260918's (as live). Handing a ride back to
-- auto-dispatch now also makes it an AUTO ride again.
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

  if p_driver is not null then
    select d.vehicle_id into v_vehicle
      from public.drivers d
     where d.driver_id = p_driver and d.event_id = v_event;
    if not found then
      return 'DRIVER_NOT_IN_EVENT';
    end if;
  end if;

  update public.rides
     set driver_id     = p_driver,
         vehicle_id    = v_vehicle,
         status        = case when p_driver is null then 'PENDING_DISPATCH' else 'SCHEDULED' end,
         dispatch_mode = case when p_driver is null then 'AUTO' else dispatch_mode end
   where ride_id = p_ride_id;

  return 'OK';
end;
$$;

-- Planning a ride: 20261007's, plus a manual mode with an optional car. The
-- signature grows, so the old one is dropped rather than left as an overload
-- PostgREST could not choose between.
drop function if exists public.admin_create_ride(uuid, uuid, uuid, timestamptz, integer, text[], text, integer, uuid, text, text);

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
  p_notes       text,
  p_manual      boolean default false,
  p_vehicle     uuid    default null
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
  v_manual  boolean := coalesce(p_manual, false);
  v_res     text;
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

  if v_manual and p_driver is not null then
    raise exception 'A ride booked by hand gets a car, not a driver — the car''s driver takes it';
  end if;
  if not v_manual and p_vehicle is not null then
    raise exception 'Choose manual dispatch to book a particular car';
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
    est_duration_minutes, ride_kind, planned_by, dispatch_mode
  ) values (
    p_event, v_guests[1], p_pickup, p_dropoff,
    p_when, v_party, nullif(left(coalesce(p_ref, ''), 40), ''),
    nullif(left(coalesce(p_notes, ''), 500), ''), 'PENDING_DISPATCH',
    p_est_minutes, p_kind, auth.uid(),
    case when v_manual then 'MANUAL' else 'AUTO' end
  ) returning ride_id into v_ride;

  foreach v_g in array v_guests loop
    insert into public.ride_guests (ride_id, guest_id, event_id, pin)
    values (v_ride, v_g, p_event, public.gen_ride_pin());
  end loop;

  if v_manual then
    if p_vehicle is not null then
      v_res := public.admin_assign_vehicle(v_ride, p_vehicle);
      if v_res <> 'OK' then
        raise exception '%', case v_res
          when 'VEHICLE_NOT_IN_EVENT' then 'That car is not on this wedding'
          when 'TOO_SMALL'            then 'That car has too few seats for this party'
          when 'CAR_UNAVAILABLE'      then 'That car is not hired or not available at that time'
          when 'CAR_BUSY'             then 'That car is already booked for an overlapping ride'
          else 'That car could not be booked (' || v_res || ')'
        end;
      end if;
    end if;
  elsif p_driver is not null then
    update public.rides
       set driver_id = p_driver, vehicle_id = v_vehicle, status = 'SCHEDULED'
     where ride_id = v_ride;
  else
    perform public.dispatch_ride(v_ride);
  end if;

  return v_ride;
end;
$$;

-- ==================================================================
-- 5. Triggers that keep the board honest
-- ==================================================================

-- A driver joins, leaves or changes car: the manual rides on both cars follow.
create or replace function public.drivers_follow_car()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.rides_follow_car(new.vehicle_id);
  if tg_op = 'UPDATE' and old.vehicle_id is distinct from new.vehicle_id then
    perform public.rides_follow_car(old.vehicle_id);
  end if;
  return null;
end;
$$;

drop trigger if exists drivers_follow_car_trg on public.drivers;
create trigger drivers_follow_car_trg
  after insert or update of vehicle_id, is_active on public.drivers
  for each row execute function public.drivers_follow_car();

-- A driver is deleted. No guard (the family's decision): their upcoming
-- auto rides go back to dispatch, their manual rides go to the car's next
-- driver or wait on the car, and the foreign key empties the rest.
create or replace function public.drivers_before_delete()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- The whole wedding is being deleted (its row is already gone by the time
  -- the cascade reaches here): rewriting rows the same cascade is deleting
  -- would abort it, and there is nobody left to tell.
  if not exists (select 1 from public.events e where e.id = old.event_id) then
    return old;
  end if;

  update public.rides
     set driver_id = null, vehicle_id = null, status = 'PENDING_DISPATCH'
   where driver_id = old.driver_id
     and dispatch_mode = 'AUTO'
     and status = 'SCHEDULED';

  if old.vehicle_id is not null then
    perform public.rides_follow_car(old.vehicle_id, old.driver_id);
  end if;

  -- A manual ride on a car this driver no longer drives.
  update public.rides
     set driver_id = null
   where driver_id = old.driver_id
     and dispatch_mode = 'MANUAL'
     and status = 'SCHEDULED';

  return old;
end;
$$;

drop trigger if exists drivers_before_delete_trg on public.drivers;
create trigger drivers_before_delete_trg
  before delete on public.drivers
  for each row execute function public.drivers_before_delete();

-- A car is deleted: its upcoming manual rides need a car again.
create or replace function public.fleet_vehicles_before_delete()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- The whole wedding is being deleted (its row is already gone by the time
  -- the cascade reaches here): rewriting rows the same cascade is deleting
  -- would abort it, and there is nobody left to tell.
  if not exists (select 1 from public.events e where e.id = old.event_id) then
    return old;
  end if;

  update public.rides
     set vehicle_id = null, driver_id = null, status = 'PENDING_DISPATCH'
   where vehicle_id = old.id
     and dispatch_mode = 'MANUAL'
     and status = 'SCHEDULED';
  return old;
end;
$$;

drop trigger if exists fleet_vehicles_before_delete_trg on public.fleet_vehicles;
create trigger fleet_vehicles_before_delete_trg
  before delete on public.fleet_vehicles
  for each row execute function public.fleet_vehicles_before_delete();

-- A ride that had not happened yet is deleted: the people expecting it are
-- told, exactly as if it had been cancelled. BEFORE, so ride_guests still
-- exist to address. Also fires through the place-delete cascade (20261022),
-- which is the same news for the guest. Never blocks the delete.
create or replace function public.rides_before_delete_notify()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_jobs   jsonb := '[]'::jsonb;
  v_when   text;
  v_pickup text;
begin
  -- The whole wedding is being deleted (its row is already gone by the time
  -- the cascade reaches here): rewriting rows the same cascade is deleting
  -- would abort it, and there is nobody left to tell.
  if not exists (select 1 from public.events e where e.id = old.event_id) then
    return old;
  end if;

  if old.status not in ('PENDING_DISPATCH', 'SCHEDULED') or old.scheduled_time < now() then
    return old;
  end if;

  v_when := to_char(old.scheduled_time at time zone 'Asia/Kolkata', 'DD Mon, HH24:MI');
  select l.name into v_pickup from public.authorized_locations l where l.id = old.pickup_location_id;

  v_jobs := v_jobs || public.push_jobs_ride_guests(
    old.ride_id,
    'Your cab was cancelled',
    v_when || coalesce(' · ' || v_pickup, ''),
    'ride:' || old.ride_id || ':cancelled'
  );
  if old.driver_id is not null then
    v_jobs := v_jobs || public.push_jobs_driver(
      old.driver_id,
      'Trip cancelled',
      v_when || coalesce(' · ' || v_pickup, '') || '. You don''t need to go.',
      'ride:' || old.ride_id || ':cancelled'
    );
  end if;

  perform public.push_dispatch(v_jobs);
  return old;
exception when others then
  return old;
end;
$$;

drop trigger if exists rides_before_delete_notify_trg on public.rides;
create trigger rides_before_delete_notify_trg
  before delete on public.rides
  for each row execute function public.rides_before_delete_notify();

-- Ride pushes: 20260925's, plus "Car booked" when a manual ride gets a car
-- and nobody drives it yet (a driver on the car gets the usual "Driver
-- assigned" instead).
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
  v_car        text;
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

    if new.driver_id is null and new.vehicle_id is not null
       and new.vehicle_id is distinct from old.vehicle_id then
      select fv.vehicle_name || coalesce(' · ' || nullif(btrim(fv.vehicle_plate), ''), '')
        into v_car
        from public.fleet_vehicles fv where fv.id = new.vehicle_id;
      v_jobs := v_jobs || public.push_jobs_ride_guests(
        new.ride_id,
        'Car booked',
        coalesce(v_car, 'A car') || ' is booked for you' || coalesce(' from ' || v_pickup, '')
          || ' · ' || v_when || '. We''ll tell you who is driving.',
        'ride:' || new.ride_id || ':car:' || new.vehicle_id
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
  return null;
end;
$$;

-- ==================================================================
-- 6. Grants
-- ==================================================================
-- Deck calls.
revoke all on function public.admin_assign_vehicle(uuid, uuid) from public, anon;
grant execute on function public.admin_assign_vehicle(uuid, uuid) to authenticated;
revoke all on function public.admin_complete_ride(uuid) from public, anon;
grant execute on function public.admin_complete_ride(uuid) to authenticated;
revoke all on function public.admin_assign_ride(uuid, uuid) from public, anon;
grant execute on function public.admin_assign_ride(uuid, uuid) to authenticated;
revoke all on function public.admin_create_ride(uuid, uuid, uuid, timestamptz, integer, text[], text, integer, uuid, text, text, boolean, uuid) from public, anon;
grant execute on function public.admin_create_ride(uuid, uuid, uuid, timestamptz, integer, text[], text, integer, uuid, text, text, boolean, uuid) to authenticated;
revoke all on function public.redispatch_due_rides(uuid) from public, anon;
grant execute on function public.redispatch_due_rides(uuid) to authenticated;

-- Internal: helpers, sweeps and triggers.
revoke all on function public.car_driver_for(uuid, timestamptz, uuid)  from public, anon, authenticated;
revoke all on function public.rides_follow_car(uuid, uuid)             from public, anon, authenticated;
revoke all on function public.dispatch_ride(uuid)                      from public, anon, authenticated;
revoke all on function public.expire_stale_rides(uuid)                 from public, anon, authenticated;
revoke all on function public.dispatch_queued_rides(uuid)              from public, anon, authenticated;
revoke all on function public.transport_supply(uuid, timestamptz, integer, uuid, uuid) from public, anon, authenticated;
revoke all on function public.rides_stamp_lifecycle()                  from public, anon, authenticated;
revoke all on function public.rides_push_notify()                      from public, anon, authenticated;
revoke all on function public.drivers_follow_car()                     from public, anon, authenticated;
revoke all on function public.drivers_before_delete()                  from public, anon, authenticated;
revoke all on function public.fleet_vehicles_before_delete()           from public, anon, authenticated;
revoke all on function public.rides_before_delete_notify()             from public, anon, authenticated;

commit;

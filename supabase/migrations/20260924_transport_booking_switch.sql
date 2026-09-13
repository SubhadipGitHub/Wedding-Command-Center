-- One switch for guest cab booking
-- ------------------------------------------------------------------
-- Until now a guest saw the Travel & cab tab only if three invisible things
-- happened to line up: the day they wanted had to fall inside a window derived
-- from the ceremony dates (or hand-pinned), that day had to carry a hired car,
-- and a driver had to be rostered on it. None of that is visible from the
-- guest's side, and the usual failure was a family who had set none of it
-- wondering aloud why nobody could book a cab.
--
-- It is now one flag on the wedding: `events.transport_booking_enabled`,
-- switched from the command centre's Events tab. On, and guests may ask for a
-- car on any day. Off, and the booking form is not there at all.
--
-- **The car check stays.** A guest still cannot book a slot with no driver on
-- duty, or no car big enough for their party, because that ride could never
-- have been served — and the form is a much kinder place to learn that than
-- the airport. What is gone is the *date window* as a gate: an event with no
-- ceremony dates and no hire dates no longer locks its guests out.
--
-- **The window keeps its other job.** `event_transport_window`,
-- `admin_set_transport_window` and the three `transport_window_*` columns are
-- untouched: they lay out the roster grid and the coverage read-out on the
-- family's Shifts tab. That is planning, not gating.
--
-- **Family dispatch is unaffected.** The switch is guest-facing only. Whatever
-- it is set to, the family can still raise a ride by hand on the dispatch
-- board — someone telephoning the house is not a booking form.

begin;

-- ------------------------------------------------------------------
-- 1. The flag
-- ------------------------------------------------------------------
-- Default false, so a wedding created after this migration starts with the
-- feature off and turns it on deliberately. Weddings that already exist are a
-- different question: switching the tab off under a guest who is mid-booking
-- would be this migration breaking something that worked. So on the way in —
-- and only on the way in, never on a re-run — any event that already has an
-- active driver with a vehicle is switched on. An event with no fleet at all
-- could not serve a ride anyway and stays off.
do $$
begin
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public'
       and table_name   = 'events'
       and column_name  = 'transport_booking_enabled'
  ) then
    alter table public.events
      add column transport_booking_enabled boolean not null default false;

    update public.events e
       set transport_booking_enabled = true
     where exists (
       select 1
         from public.drivers d
         join public.fleet_vehicles fv
           on fv.id = d.vehicle_id and fv.event_id = d.event_id
        where d.event_id = e.id
          and d.is_active
     );
  end if;
end $$;

comment on column public.events.transport_booking_enabled is
  'Guest-facing switch for the RSVP Travel & cab tab. Off hides the booking '
  'form (a guest with a live ride still sees that ride). Never gates family '
  'dispatch.';

-- ------------------------------------------------------------------
-- 2. Servable days, over any span
-- ------------------------------------------------------------------
-- The body of the old `transport_bookable_dates` lifted out so it can be asked
-- about a span that is not the event's window — which is exactly what the
-- guest's form now needs, the window no longer being its bound.
--
-- Internal: no permission check, because both callers apply their own. Never
-- granted, same posture as the function it came out of.
create or replace function public.transport_bookable_dates_between(
  p_event uuid,
  p_from  date,
  p_to    date
) returns table (d date, cars integer)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  -- Belt and braces, inherited from the original: never enumerate more than a
  -- little over a year however wide a span the caller asks for.
  select g::date, c.n
    from generate_series(p_from, least(p_to, p_from + 400), interval '1 day') g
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
$$;

-- Same signature, same return type, same meaning as before — the window-bound
-- version, now a thin wrapper. Its one remaining caller is
-- `admin_transport_coverage`, which draws the family's roster grid.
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

  return query
  select b.d, b.cars
    from public.transport_bookable_dates_between(p_event, v_start, v_end) b;
end;
$$;

-- ------------------------------------------------------------------
-- 3. What the guest's form is told
-- ------------------------------------------------------------------
-- A column is added, so this is a drop and a re-create rather than a replace —
-- and the grant below is restated because dropping took it with it.
--
-- `window_start`/`window_end` keep their names and lose their old meaning:
-- they are no longer the event's window but simply the range the date picker
-- should allow — today in Kolkata, out to a year. `bookable_dates` is the same
-- promise it always was, "days we have a car on the road", now enumerated over
-- that range instead of over the window.
drop function if exists public.transport_booking_window(uuid);

create function public.transport_booking_window(p_token uuid)
returns table (
  booking_enabled boolean,
  window_start    date,
  window_end      date,
  bookable_dates  date[],
  time_zone       text
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_event uuid;
  v_today date;
begin
  select g.event_id into v_event from public.guests g where g.rsvp_token = p_token;
  if v_event is null then
    return;                             -- unknown/retired link
  end if;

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
-- 4. The booking itself
-- ------------------------------------------------------------------
-- Same signature, so this stays a replace. Three changes, and nothing else:
--
--   * the switch is checked first, before any of the work;
--   * the window bounds check is gone, replaced by "not in the past, and not
--     more than a year out" — which the window used to enforce by accident and
--     now nothing would;
--   * the day-level car check no longer goes through the window-bound
--     `transport_bookable_dates`, which would have re-imposed the window by
--     the back door. It asks about the one day instead.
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

  if p_when is null then
    raise exception 'Please choose when you need the car';
  end if;

  -- Fifteen minutes of slack, not zero: the picker is minute-granular and a
  -- phone's clock is its own opinion. Somebody booking "in two minutes" should
  -- not be told they are booking in the past.
  if p_when < now() - interval '15 minutes' then
    raise exception 'That time has already gone — please pick one in the future';
  end if;

  if p_when > now() + interval '365 days' then
    raise exception 'That is more than a year away — please book nearer the time';
  end if;

  v_date := (p_when at time zone 'Asia/Kolkata')::date;

  -- A guest can never book seats for more people than they were invited for.
  -- Clamped here rather than at the insert, so the availability checks below
  -- look for a car the size we will actually send.
  v_party := least(greatest(coalesce(p_party, 1), 1), greatest(v_invited, 1));

  -- Is there a car and a driver on the road at all that day?
  if not exists (
    select 1 from public.transport_bookable_dates_between(v_event, v_date, v_date)
  ) then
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
-- 5. Throwing the switch
-- ------------------------------------------------------------------
-- Same shape as `admin_set_transport_window`: permission-checked inside,
-- granted to `authenticated` only.
create or replace function public.admin_set_transport_booking(
  p_event   uuid,
  p_enabled boolean
) returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.can_write_event(p_event) then
    raise exception 'not authorised';
  end if;

  update public.events
     set transport_booking_enabled = coalesce(p_enabled, false),
         updated_at                = now()
   where id = p_event;

  return found;
end;
$$;

-- ------------------------------------------------------------------
-- 6. The command centre needs to see the flag
-- ------------------------------------------------------------------
-- `my_events` is what the deck loads on sign-in, and the event it returns is
-- already the one every tab reads its settings from — so the switch rides
-- along there rather than costing a second round trip. A column is added, so
-- again a drop and a re-create, and the grant is restated.
drop function if exists public.my_events();

create function public.my_events()
returns table (
  id                        uuid,
  name                      text,
  slug                      text,
  wedding_date              date,
  location                  text,
  created_by                uuid,
  role                      text,
  member_count              integer,
  created_at                timestamptz,
  transport_booking_enabled boolean
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select e.id,
         e.name,
         e.slug,
         e.wedding_date,
         e.location,
         e.created_by,
         m.role,
         (select count(*)::int from public.event_members x where x.event_id = e.id),
         e.created_at,
         e.transport_booking_enabled
  from public.events e
  join public.event_members m on m.event_id = e.id and m.user_id = auth.uid()
  order by e.wedding_date nulls last, e.name;
$$;

-- ------------------------------------------------------------------
-- 7. Grants — same posture as 20260912
-- ------------------------------------------------------------------
-- Guest-facing (token-gated). Dropped above, so this is a fresh grant.
revoke all on function public.transport_booking_window(uuid) from public, anon;
grant execute on function public.transport_booking_window(uuid) to anon, authenticated;

-- Replaced, which keeps its grants; restated anyway, per 20260914's habit.
revoke all on function public.rsvp_ride_request(uuid, uuid, uuid, timestamptz, integer, text) from public, anon;
grant execute on function public.rsvp_ride_request(uuid, uuid, uuid, timestamptz, integer, text) to anon, authenticated;

-- Admin (permission-checked inside, or member-scoped by its own join).
revoke all on function public.admin_set_transport_booking(uuid, boolean) from public, anon;
grant execute on function public.admin_set_transport_booking(uuid, boolean) to authenticated;
revoke all on function public.my_events() from public, anon;
grant execute on function public.my_events() to authenticated;

-- Internal: only the other definer functions call these.
revoke all on function public.transport_bookable_dates(uuid) from public, anon, authenticated;
revoke all on function public.transport_bookable_dates_between(uuid, date, date)
  from public, anon, authenticated;

commit;

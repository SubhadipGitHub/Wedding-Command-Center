-- Letting a guest call the car off after it has set out
-- ------------------------------------------------------------------
-- `rsvp_ride_cancel` stopped at SCHEDULED: the moment a driver tapped "I'm on
-- my way" the guest's only remaining option was to telephone them. That is the
-- exact moment a cancellation is most likely — the flight is delayed, someone
-- else has offered a lift — and the guest page simply hid the button.
--
-- EN_ROUTE is now cancellable. IN_PROGRESS is not, and deliberately: the PIN
-- handshake has happened, the guest is in the car, and ending that journey is
-- a conversation between them and the driver, not a button.
--
-- The half that makes it safe is the second function. `driver_manifest` only
-- ever returned SCHEDULED / EN_ROUTE / IN_PROGRESS, so a cancelled trip
-- vanished from the runsheet with no word — a driver already halfway to the
-- airport would simply find the job gone and keep driving. It now also returns
-- a trip cancelled in the last two hours, so the console can say so and stand
-- them down, after which it ages out on its own.

begin;

-- When, so the manifest can age a cancellation out rather than showing every
-- cancelled trip for ever. Nullable: rides cancelled before this migration
-- have no honest answer, and null keeps them out of the window.
alter table public.rides add column if not exists cancelled_at timestamptz;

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

  -- Their own ride, and only before they are actually in the car.
  update public.rides r
     set status = 'CANCELLED',
         cancelled_at = now()
   where r.ride_id = p_ride_id
     and r.status in ('PENDING_DISPATCH', 'SCHEDULED', 'EN_ROUTE')
     and exists (select 1 from public.ride_guests rg
                  where rg.ride_id = r.ride_id and rg.guest_id = v_guest);

  return found;
end;
$$;

-- Same columns, same order — only the status filter changes, so this stays a
-- replace rather than a drop, and the grants survive.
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
     and (
       r.status in ('SCHEDULED', 'EN_ROUTE', 'IN_PROGRESS')
       -- A trip called off under the driver, recent enough that they may still
       -- be driving to it. Two hours, then it stops cluttering the runsheet.
       or (r.status = 'CANCELLED' and r.cancelled_at > now() - interval '2 hours')
     )
   order by r.scheduled_time;
$$;

commit;

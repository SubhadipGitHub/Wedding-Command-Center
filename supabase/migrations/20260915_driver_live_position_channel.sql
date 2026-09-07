-- The family's map could not see a driver who was on duty
-- ------------------------------------------------------------------
-- 20260913 gave the driver console two ways to report a position: a durable
-- upsert into `driver_locations` every 15 seconds, and a Realtime broadcast
-- every 3 seconds so the family's map moves between those writes. The map
-- listens on a channel named per event — `drivers-live:<event_id>` — but the
-- console had no way to know its own event, so it broadcast on a bare
-- `drivers-live` that nothing subscribed to. Every one of those sends went
-- nowhere.
--
-- `driver_me` is the console's one call for "who am I", so the event id goes
-- there. It is the driver's own wedding and it grants nothing on its own:
-- every table is behind RLS keyed on can_read_event, and the anon role reaches
-- this schema only through the SECURITY DEFINER functions 20260913 and 20260914
-- granted, each of which re-derives the event from the caller's own token
-- rather than trusting an id passed in. What it does buy is a channel name
-- scoped to one wedding, so a second wedding in the same database is not
-- listening to the first one's cars.
--
-- Nothing else about the function changes: still session-gated through
-- driver_from_session, still no PIN, no token and no other driver's row.

begin;

-- The return type gains a column, which `create or replace` cannot do.
drop function if exists public.driver_me(uuid);

create or replace function public.driver_me(p_session uuid)
returns table (
  driver_id uuid, name text, phone text,
  vehicle_name text, vehicle_plate text, seats integer,
  total_kms_completed numeric,
  event_id uuid
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select d.driver_id, d.name, d.phone,
         fv.vehicle_name, fv.vehicle_plate, fv.seats,
         d.total_kms_completed,
         d.event_id
    from public.drivers d
    left join public.fleet_vehicles fv on fv.id = d.vehicle_id
   where d.driver_id = public.driver_from_session(p_session);
$$;

-- Dropping the function dropped its grants with it.
revoke all on function public.driver_me(uuid) from public, anon;
grant execute on function public.driver_me(uuid) to anon, authenticated;

commit;

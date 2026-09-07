-- A face on the car that is coming for you
-- ------------------------------------------------------------------
-- A guest waiting at arrivals is told a name, a vehicle and a plate, and then
-- has to work out which of forty identical white sedans is theirs. The PIN
-- handshake settles who gets in the car, but only after they have already
-- walked up to a stranger. A photograph is the piece that was missing from the
-- front of that exchange, and it is the driver's own to set — they take it on
-- the phone already in their hand, from the console they sign into anyway.
--
-- Where the image lives. Not Storage: the driver console holds no Supabase
-- session at all (it is PIN-gated through SECURITY DEFINER functions on the
-- anon key), so an upload would mean a public write bucket or a whole second
-- auth path for one photograph. Instead the console downscales the capture to
-- 320px and stores the result as a `data:` URL in this column — twenty-odd
-- kilobytes, no bucket, no policies, and it travels with the row through the
-- same three functions everything else here already goes through.
--
-- `photo_url` also accepts an ordinary https link, so a family that would
-- rather host the images somewhere can paste one in and nothing else changes.
--
-- Who can see it:
--   * the driver, in their own profile tab, behind their PIN
--   * a guest, but only on a ride of their own that this driver is assigned to
--   * the family, who can already read the whole drivers table under RLS
--
-- Nothing here widens the anon surface beyond one new session-gated function.

begin;

alter table public.drivers add column if not exists photo_url text;

comment on column public.drivers.photo_url is
  'Driver''s photo: a downscaled data: URL written by the driver console, or an https link. Shown to the driver, to guests on their own ride, and to the family.';

-- ------------------------------------------------------------------
-- 1. The driver sets their own photo
-- ------------------------------------------------------------------
-- Session-gated exactly like every other driver_* function: the caller proves
-- who they are with the session token driver_login minted, and the driver id
-- is derived from it rather than passed in.
--
-- The size cap is the load-bearing part. This column is read by the guest page
-- on a 30-second poll and by the family's driver table, so an unbounded blob
-- here would be paid for on every one of those reads. 200 000 characters is
-- roughly 150 KB of image — an order of magnitude more than the console's own
-- 320px JPEG needs, and small enough that a pasted photograph cannot turn the
-- guest's travel tab into a megabyte per refresh.
create or replace function public.driver_set_photo(p_session uuid, p_photo text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_driver uuid;
  v_photo  text;
begin
  v_driver := public.driver_from_session(p_session);
  if v_driver is null then
    return false;
  end if;

  v_photo := nullif(btrim(coalesce(p_photo, '')), '');

  -- Clearing it is a legitimate thing to want.
  if v_photo is null then
    update public.drivers set photo_url = null where driver_id = v_driver;
    return true;
  end if;

  if length(v_photo) > 200000 then
    raise exception 'That photo is too large. Please take it again.';
  end if;

  -- An image this page produced, or a link to one. Anything else — a
  -- javascript: URL, an SVG carrying script — is refused rather than stored
  -- and later rendered into three different pages.
  if v_photo !~* '^data:image/(png|jpe?g|webp);base64,[a-z0-9+/=[:space:]]+$'
     and v_photo !~* '^https://[^[:space:]]+$' then
    raise exception 'That does not look like a photo.';
  end if;

  update public.drivers set photo_url = v_photo where driver_id = v_driver;
  return true;
end;
$$;

-- ------------------------------------------------------------------
-- 2. The driver's own row gains the photo
-- ------------------------------------------------------------------
-- The return type gains a column, which `create or replace` cannot do — same
-- shape as 20260915, including the re-grant that dropping it takes away.
drop function if exists public.driver_me(uuid);

create or replace function public.driver_me(p_session uuid)
returns table (
  driver_id uuid, name text, phone text,
  vehicle_name text, vehicle_plate text, seats integer,
  total_kms_completed numeric,
  event_id uuid,
  photo_url text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select d.driver_id, d.name, d.phone,
         fv.vehicle_name, fv.vehicle_plate, fv.seats,
         d.total_kms_completed,
         d.event_id,
         d.photo_url
    from public.drivers d
    left join public.fleet_vehicles fv on fv.id = d.vehicle_id
   where d.driver_id = public.driver_from_session(p_session);
$$;

-- ------------------------------------------------------------------
-- 3. The guest sees the face of the driver assigned to them
-- ------------------------------------------------------------------
-- Same widening, same reason for the drop. The row is still reached only
-- through the guest's own rsvp_token and their own ride_guests row, so this
-- shows a guest the driver coming for them and nobody else's.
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
  driver_photo_url text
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
         d.photo_url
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
-- 4. Grants
-- ------------------------------------------------------------------
-- 20260912's rule: revoke from `public, anon` first — Supabase grants EXECUTE
-- to anon by name as well as to PUBLIC, so revoking from PUBLIC alone changes
-- nothing an anon caller can do — then grant back only where it is needed.
-- Both dropped functions lost their grants with the drop.
revoke all on function public.driver_set_photo(uuid, text) from public, anon;
revoke all on function public.driver_me(uuid) from public, anon;
revoke all on function public.rsvp_transport_lookup(uuid) from public, anon;

grant execute on function public.driver_set_photo(uuid, text) to anon, authenticated;
grant execute on function public.driver_me(uuid) to anon, authenticated;
grant execute on function public.rsvp_transport_lookup(uuid) to anon, authenticated;

commit;

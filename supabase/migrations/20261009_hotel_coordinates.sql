-- Where each hotel is, so the Rooms tab can put it on a map
-- ------------------------------------------------------------------
-- The Rooms → Map view draws one pin per hotel, coloured by how many rooms
-- it has free on the night being looked at. `hotels.location` is a free-text
-- address and can't be pinned without a geocoding service, which would send
-- the family's hotel list to a third party. So the deck stores coordinates
-- instead, set by the organiser: from a Transport stop of the same name, a
-- pasted Google Maps link, or a click on the map.
--
--   hotels.lat   latitude in degrees, null until somebody pins the hotel
--   hotels.lng   longitude in degrees, null until somebody pins the hotel
--
-- Both or neither: a pin with half a coordinate is no pin. The existing
-- event-scoped policies on hotels already cover the new columns, and nothing
-- anon-callable returns them.
--
-- Safe to re-run.

begin;

alter table public.hotels add column if not exists lat double precision;
alter table public.hotels add column if not exists lng double precision;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.hotels'::regclass and conname = 'hotels_coordinates_check'
  ) then
    alter table public.hotels
      add constraint hotels_coordinates_check check (
        (lat is null and lng is null)
        or (lat between -90 and 90 and lng between -180 and 180)
      );
  end if;
end $$;

commit;

-- Deleting a pickup point deletes the rides that start or end there
-- ------------------------------------------------------------------
-- rides.pickup_location_id and rides.dropoff_location_id were
-- `on delete restrict` (20260913), so a place any ride had ever used,
-- cancelled ones included, could never leave Transport → Places. A
-- mistyped or abandoned stop stayed in every guest's and driver's list
-- for the rest of the wedding.
--
-- Both keys now cascade. DESTRUCTIVE by design: deleting a place deletes
-- every ride to or from it, and with them (through their own cascades
-- from 20260913 and 20260918) the ride's guests, GPS route points and
-- decline records. This includes completed rides and trips under way.
-- The deck's confirm says how many rides go and how many are still live
-- before anything is sent.
--
-- No trigger on rides fires on delete (checked 2026-11-30: the only
-- triggers are BEFORE/AFTER INSERT OR UPDATE), and nothing else references
-- rides or authorized_locations, so the cascade stops here.
--
-- Safe to re-run.

begin;

alter table public.rides drop constraint if exists rides_pickup_location_id_fkey;
alter table public.rides
  add constraint rides_pickup_location_id_fkey
  foreign key (pickup_location_id) references public.authorized_locations(id) on delete cascade;

alter table public.rides drop constraint if exists rides_dropoff_location_id_fkey;
alter table public.rides
  add constraint rides_dropoff_location_id_fkey
  foreign key (dropoff_location_id) references public.authorized_locations(id) on delete cascade;

-- The cascade looks rides up by each key; rides_pickup_location_id_idx and
-- rides_dropoff_location_id_idx already exist live, so none are added here.

commit;

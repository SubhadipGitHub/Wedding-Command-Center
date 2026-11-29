-- Room checks read the whole booking row: run them as their owner
-- ------------------------------------------------------------------
-- 20261015 took SELECT on room_bookings' cost columns away from
-- `authenticated`. Two trigger functions ran as the caller and loaded the
-- booking with `select * into b from public.room_bookings`, which needs
-- SELECT on every column, so after 20261015 they failed with
-- "permission denied for table room_bookings":
--
--   room_assignments_check_beds()   every room assignment (putting anyone
--                                   in a room)
--   room_override_check()           every per-night / per-room setting
--                                   (20261013)
--
-- Both now run as their owner. They're trigger functions, so nobody can
-- call them through the API (EXECUTE was already revoked). They only check
-- or stamp the row the caller is writing, which the caller's own RLS
-- already allowed. And search_path is pinned on both.
--
-- Also indexes the six created_by columns (20261010 / 20261014), which the
-- performance advisor flagged as unindexed foreign keys: deleting an
-- account would otherwise scan each table.
--
-- Safe to re-run.

begin;

alter function public.room_assignments_check_beds() security definer;
alter function public.room_override_check() security definer;

revoke all on function public.room_assignments_check_beds() from public, anon, authenticated;
revoke all on function public.room_override_check() from public, anon, authenticated;

create index if not exists guests_created_by_idx         on public.guests (created_by);
create index if not exists vendors_created_by_idx        on public.vendors (created_by);
create index if not exists fleet_vehicles_created_by_idx on public.fleet_vehicles (created_by);
create index if not exists room_bookings_created_by_idx  on public.room_bookings (created_by);
create index if not exists expenses_created_by_idx       on public.expenses (created_by);
create index if not exists attachments_created_by_idx    on public.attachments (created_by);

commit;

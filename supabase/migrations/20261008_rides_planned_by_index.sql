-- Index rides.planned_by
-- ------------------------------------------------------------------
-- 20261007 added `rides.planned_by` as a foreign key to auth.users with no
-- covering index, which the Supabase performance advisor flags
-- (unindexed_foreign_keys). Without it, deleting a user account scans every
-- ride to null the column, and any "planned by" lookup does the same.
--
-- Partial: guest-booked rides leave it null and never need finding by it.
--
-- Safe to re-run.

begin;

create index if not exists rides_planned_by_idx
  on public.rides (planned_by)
  where planned_by is not null;

commit;

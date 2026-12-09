-- A viewer sees no money
-- ------------------------------------------------------------------
-- Money in the deck (costs, payments, expenses, and the files attached to
-- them) was visible to every role but the three coordinators. Viewers are
-- added to that list: a viewer now sees the wedding without its money, the
-- same as a coordinator.
--
-- Every money gate in the database goes through one function, so changing it
-- is the whole change:
--   * the money views, through vendor_money_rows, room_booking_money_rows and
--     fleet_vehicle_money_rows (20261015): a viewer's rows come back without
--     their costs;
--   * the read policies on expenses and attachments, and on their files in
--     Storage (deck_attachments_read, 20261014): a viewer reads none;
--   * fleet_vehicles_keep_money (20261027): a viewer can't write cars at all,
--     so nothing changes there.
--
-- The deck mirrors this in lib/eventAccess.ts (canSeeMoney).
--
-- Same signature, language and grants as before (create or replace keeps the
-- grants). No table or row is changed by applying this file.
--
-- Safe to re-run.

begin;

create or replace function public.can_see_money(p_event uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(public.event_role(p_event) in ('owner', 'admin', 'editor'), false);
$$;

commit;

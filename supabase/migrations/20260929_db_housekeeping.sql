-- Housekeeping from the database advisors, plus pruning dead push subscriptions
-- ------------------------------------------------------------------
-- Nothing here changes what anyone can see or do.
--
-- 1. Indexes on the 17 foreign keys that had none. At this size the lookups
--    are cheap either way; what an index on a foreign key really buys is the
--    delete on the other side — removing a vehicle, a location or a guest has
--    to find its referencing rows, and without one that is a scan of the
--    whole referencing table inside the delete.
--
-- 2. Two policies re-read auth.uid() / auth.jwt() once per row. Wrapped in a
--    sub-select they are evaluated once per statement. Same logic, word for
--    word otherwise.
--
-- 3. push_prune_gone(). /api/push hands back the endpoints the push service
--    says no longer exist (404/410 — the app was uninstalled or permission
--    revoked), but the route has no database access by design and pg_net is
--    fire-and-forget, so nothing ever read that answer: dead subscriptions
--    were posted to on every ride change for ever. pg_net keeps each response
--    for six hours; this reads the `gone` lists out of them and deletes those
--    rows, every 30 minutes where pg_cron is available (it is on the live
--    project). Internal only — never granted to anyone.
--
-- Not done, deliberately: moving pg_net out of `public`. It isn't
-- relocatable, so it would mean dropping and recreating the extension under
-- the live push trigger, to silence a lint about where its registration lives.
--
-- Safe to re-run.

begin;

-- 1. Foreign-key indexes -------------------------------------------------------
create index if not exists drivers_vehicle_id_idx                  on public.drivers (vehicle_id);
create index if not exists event_invitations_accepted_by_idx       on public.event_invitations (accepted_by);
create index if not exists event_invitations_invited_by_idx        on public.event_invitations (invited_by);
create index if not exists event_members_invited_by_idx            on public.event_members (invited_by);
create index if not exists events_created_by_idx                   on public.events (created_by);
create index if not exists parties_head_of_party_guest_id_idx      on public.parties (head_of_party_guest_id);
create index if not exists push_subscriptions_user_id_idx          on public.push_subscriptions (user_id);
create index if not exists ride_route_points_event_id_idx          on public.ride_route_points (event_id);
create index if not exists rides_accepted_by_driver_id_idx         on public.rides (accepted_by_driver_id);
create index if not exists rides_cancelled_by_user_id_idx          on public.rides (cancelled_by_user_id);
create index if not exists rides_dropoff_location_id_idx           on public.rides (dropoff_location_id);
create index if not exists rides_pickup_location_id_idx            on public.rides (pickup_location_id);
create index if not exists rides_vehicle_id_idx                    on public.rides (vehicle_id);
create index if not exists room_assignments_guest_id_idx           on public.room_assignments (guest_id);
create index if not exists room_bookings_hotel_id_idx              on public.room_bookings (hotel_id);
create index if not exists room_bookings_vendor_id_idx             on public.room_bookings (vendor_id);
create index if not exists timeline_events_parent_event_id_idx     on public.timeline_events (parent_event_id);

-- 2. Evaluate auth.* once per statement, not once per row --------------------
drop policy if exists event_members_delete on public.event_members;
create policy event_members_delete on public.event_members
  for delete to authenticated
  using (
    (public.can_admin_event(event_id) and role <> 'owner')
    or (user_id = (select auth.uid()) and role <> 'owner')
  );

drop policy if exists event_invitations_read on public.event_invitations;
create policy event_invitations_read on public.event_invitations
  for select to authenticated
  using (
    public.can_admin_event(event_id)
    or lower(email) = lower(coalesce((select auth.jwt()) ->> 'email', ''))
  );

-- 3. Forget subscriptions the push service has declared dead -----------------
create or replace function public.push_prune_gone()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  r       record;
  v_body  jsonb;
  v_rows  integer;
  v_total integer := 0;
begin
  for r in
    select content from net._http_response
     where status_code = 200 and content like '%"gone"%'
  loop
    begin
      v_body := r.content::jsonb;
    exception when others then
      continue; -- not JSON; not one of ours
    end;
    if jsonb_typeof(v_body -> 'gone') = 'array' and jsonb_array_length(v_body -> 'gone') > 0 then
      delete from public.push_subscriptions
       where endpoint in (select jsonb_array_elements_text(v_body -> 'gone'));
      get diagnostics v_rows = row_count;
      v_total := v_total + v_rows;
    end if;
  end loop;
  return v_total;
end;
$$;

revoke all on function public.push_prune_gone() from public, anon, authenticated;

do $$
begin
  perform cron.schedule('wcd-prune-push', '*/30 * * * *', 'select public.push_prune_gone();');
exception when others then
  raise notice 'pg_cron not available; push_prune_gone() can be run by hand: %', sqlerrm;
end $$;

commit;

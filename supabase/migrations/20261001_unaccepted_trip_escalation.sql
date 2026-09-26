-- A push when a driver hasn't accepted their trip
-- ------------------------------------------------------------------
-- Until now "a driver hasn't accepted" was in-app only: the deck's own poll
-- (useDeckAlerts) raised it, but only for somebody with the deck open, and a
-- driver whose phone is face-down never heard about it again after the first
-- "New trip assigned". It had no row change to hang a trigger on — the
-- condition becomes true because time passes — so it waited for a scheduler.
-- pg_cron is available on this project (20260925's sweep runs on it), so:
--
--   escalate_unaccepted_rides()  every minute, finds rides that are SCHEDULED,
--     have a driver, and aren't accepted *by that driver*, and are overdue by
--     the deck's own rule (overdueUnaccepted in useDeckAlerts.ts): assigned
--     more than five minutes ago, or picking up within the hour. For each:
--       * the family is pushed "A driver hasn't accepted their trip", tagged
--         `ride:<id>:unaccepted:<driver>` — the same id as the in-app notice,
--         so a phone with the deck open shows one notification, not two;
--       * the driver is pushed once: "Please accept your trip".
--     Then the ride is stamped so it isn't raised again.
--
--   rides.accept_escalated_at / accept_escalated_driver_id  the stamp. Keyed on
--     the driver, so handing the trip to somebody else can escalate again, and
--     read as "already escalated" only while it is still the same driver.
--
-- One push each, by the rule the push layer already keeps (README, "What it
-- will not do"): no repeating nag. Rides whose pickup is more than two hours
-- past are left alone — expire_stale_rides() is what deals with those — so
-- enabling this never floods anyone with history. No automatic reassignment:
-- this puts it in front of a person, the same decision the deck made.
--
-- Stamping updates the ride, which runs the rides triggers: rides_push_notify
-- sees no driver or status change and sends nothing; the stamp triggers only
-- complete fields they own. Internal only — granted to nobody.
--
-- Safe to re-run.

begin;

alter table public.rides add column if not exists accept_escalated_at        timestamptz;
alter table public.rides add column if not exists accept_escalated_driver_id uuid
  references public.drivers(driver_id) on delete set null;
create index if not exists rides_accept_escalated_driver_id_idx on public.rides (accept_escalated_driver_id);

create or replace function public.escalate_unaccepted_rides()
returns integer
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  r        record;
  v_jobs   jsonb;
  v_when   text;
  v_pickup text;
  v_driver text;
  v_count  integer := 0;
begin
  for r in
    select ride_id, event_id, driver_id, scheduled_time, pickup_location_id
      from public.rides
     where status = 'SCHEDULED'
       and driver_id is not null
       and (accepted_at is null or accepted_by_driver_id is distinct from driver_id)
       and accept_escalated_driver_id is distinct from driver_id
       and scheduled_time > now() - interval '2 hours'
       and (
             assigned_at < now() - interval '5 minutes'
          or (scheduled_time > now() and scheduled_time < now() + interval '1 hour')
       )
     order by scheduled_time
     limit 20
  loop
    begin
      v_when := to_char(r.scheduled_time at time zone 'Asia/Kolkata', 'DD Mon, HH24:MI');
      select l.name into v_pickup from public.authorized_locations l where l.id = r.pickup_location_id;
      select d.name into v_driver from public.drivers d where d.driver_id = r.driver_id;

      v_jobs := public.push_jobs_family(
                  r.event_id,
                  'A driver hasn''t accepted their trip',
                  coalesce(v_driver, 'The driver') || ' · ' || v_when || coalesce(' · ' || v_pickup, '')
                    || ' — they have it but haven''t confirmed. Transport → Rides.',
                  'ride:' || r.ride_id || ':unaccepted:' || r.driver_id
                )
             || public.push_jobs_driver(
                  r.driver_id,
                  'Please accept your trip',
                  v_when || coalesce(' · ' || v_pickup, '') || '. Open your trips and tap Accept.',
                  'ride:' || r.ride_id || ':accept-reminder'
                );

      -- Stamped before dispatch: a failure to post must not leave the ride
      -- unstamped and raise it again every minute.
      update public.rides
         set accept_escalated_at = now(),
             accept_escalated_driver_id = r.driver_id
       where ride_id = r.ride_id;

      perform public.push_dispatch(v_jobs);
      v_count := v_count + 1;
    exception when others then
      -- One bad ride must not stop the sweep for the rest.
      raise notice 'escalate_unaccepted_rides: ride % skipped: %', r.ride_id, sqlerrm;
    end;
  end loop;
  return v_count;
end;
$$;

revoke all on function public.escalate_unaccepted_rides() from public, anon, authenticated;

do $$
begin
  perform cron.schedule('wcd-escalate-unaccepted', '* * * * *', 'select public.escalate_unaccepted_rides();');
exception when others then
  raise notice 'pg_cron not available; escalate_unaccepted_rides() will not run on its own: %', sqlerrm;
end $$;

commit;

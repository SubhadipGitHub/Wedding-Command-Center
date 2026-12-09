-- Queued cab requests are retried every minute, with or without a deck open
-- ------------------------------------------------------------------
-- A guest's cab request that finds no free car waits in the queue
-- (PENDING_DISPATCH) until one comes free. Three things retry it:
--
--   * the open Transport tab, every 60s (`redispatch_due_rides`) — only while
--     someone who may write transport has it open *and in the foreground*;
--     a background tab throttles its timers and a locked phone stops them;
--   * the guest's own invitation, every 120s, for their own rides only;
--   * the server's sweep (`transport_housekeeping`, pg_cron job
--     `wcd-expire-stale-rides`), which until now ran every 15 minutes.
--
-- So with no deck open and the guest's phone in their pocket, a car that
-- came free could sit unassigned for up to a quarter of an hour. This runs
-- the server's sweep every minute instead. It is cheap — it expires what has
-- run out of time, then tries the oldest 20 queued requests — and every call
-- inside it is already safe to run concurrently with the deck's own poll
-- (`dispatch_ride` takes an advisory lock; each trip is tried in its own
-- exception block).
--
-- Deliberately *not* moved to the server: `redispatch_due_rides`' second job,
-- re-choosing the nearest driver for a booked, not-yet-accepted trip inside
-- its last 90 minutes. That ranks by live GPS distance, so two drivers at
-- similar distances can swap from one minute to the next, and every swap
-- pushes "New trip assigned" to a driver and "You have a new driver" to the
-- guest. Today that only happens while a family member has Transport open;
-- running it from cron would make it constant. It stays where it is.
--
-- No function, table or row is changed by applying this file: it only
-- re-points one existing cron job.
--
-- Safe to re-run.

begin;

-- cron.schedule upserts on the job name, so this re-points the existing job
-- rather than adding a second one. In its own block, as in 20260925, so a
-- project without pg_cron still applies the file.
do $cron$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('wcd-expire-stale-rides', '* * * * *',
                          'select public.transport_housekeeping();');
    raise notice 'transport_housekeeping now runs every minute';
  else
    raise notice 'pg_cron not installed — queued rides are still retried by the app''s own polls';
  end if;
exception when others then
  raise notice 'pg_cron not rescheduled (%) — queued rides are still retried by the app''s own polls', sqlerrm;
end
$cron$;

commit;

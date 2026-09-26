-- Chasing replies: when a guest was invited, and how often they've been nudged
-- ------------------------------------------------------------------
-- The Guests tab can now send a WhatsApp reminder to anyone awaiting a reply,
-- one at a time or by walking the list in "Chase replies". WhatsApp can't
-- send in bulk; every message is still opened for a person to send.
--
--   guests.invite_sent_at    first time the RSVP link went out on WhatsApp
--                            (the moment a guest moves from draft to pending).
--                            Null for anyone sent before this existed — the
--                            app treats them as long enough ago.
--   guests.last_reminded_at  the latest reminder.
--   guests.reminder_count    how many reminders. The app stops at two (the
--                            invitation-voice rule) and suggests a call.
--
-- All three are written through the existing guests_update policy, so only an
-- editor or above can stamp them; a viewer can still open the message. None of
-- them reaches the guest: rsvp_lookup returns a fixed column list that doesn't
-- include them.
--
-- Apply before deploying the code: the new bundle writes invite_sent_at when
-- it moves a guest off draft, and that write fails on a database without the
-- column. With the migration in and the old bundle live, nothing changes.
--
-- Additive only. Safe to re-run.

begin;

alter table public.guests add column if not exists invite_sent_at   timestamptz;
alter table public.guests add column if not exists last_reminded_at timestamptz;
alter table public.guests add column if not exists reminder_count   integer not null default 0;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.guests'::regclass and conname = 'guests_reminder_count_check'
  ) then
    alter table public.guests
      add constraint guests_reminder_count_check check (reminder_count >= 0);
  end if;
end $$;

commit;

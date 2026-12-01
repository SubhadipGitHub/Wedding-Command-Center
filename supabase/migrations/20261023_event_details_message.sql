-- The wording of the "where and when" WhatsApp message, per wedding
-- ------------------------------------------------------------------
-- Events → Send and the guest row's "Send event details on WhatsApp" write
-- each guest the date, time, venue and map link of every ceremony they're
-- invited to (lib/eventDetails.ts). The wording was fixed in the code; these
-- two columns let the family write their own from Invitation → Messages.
--
--   events.details_message   the whole message: greeting, {{events}}, sign-off
--   events.details_item      one ceremony's block, repeated for each of them
--
-- Null means "use the wording built into the app", so a wedding that never
-- touches this keeps sending what it sends today, and clearing a box puts the
-- built-in wording back. Plain text with {{placeholders}}; the app fills them
-- in the browser and nothing here is ever sent anywhere by the database.
--
-- No new policy: events_update already limits writes to the owner and admins,
-- which is who edits the rest of the invitation's wording. Not exposed to the
-- guest page — no rsvp_* function returns them, and anon has no grant on events.
--
-- Safe to re-run.

begin;

alter table public.events add column if not exists details_message text;
alter table public.events add column if not exists details_item    text;

-- A runaway paste shouldn't become a WhatsApp link the browser refuses to open.
do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.events'::regclass and conname = 'events_details_message_len') then
    alter table public.events add constraint events_details_message_len check (details_message is null or char_length(details_message) <= 2000);
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.events'::regclass and conname = 'events_details_item_len') then
    alter table public.events add constraint events_details_item_len check (details_item is null or char_length(details_item) <= 1000);
  end if;
end $$;

comment on column public.events.details_message is
  'WhatsApp "event details" message wording. Placeholders: {{name}} {{ceremonies}} {{events}} {{couple}}. Null = built-in wording.';
comment on column public.events.details_item is
  'One ceremony''s block in that message. Placeholders: {{event}} {{date}} {{time}} {{venue}} {{map}} {{dress_code}} {{note}}. Null = built-in.';

commit;

-- A note for guests who declined, on the locked invitation
-- ------------------------------------------------------------------
-- With replies switched off (events.rsvp_open = false) every guest page
-- becomes a details page: each guest's ceremonies, and room and cab for those
-- coming. A guest who declined sees the same venues and times with nothing
-- saying they aren't expected, so the page puts one line above them. The
-- family can switch it off or write their own from Invitation → What guests
-- can do.
--
--   events.declined_note_enabled  show the line at all; default on
--   events.declined_note          the family's wording, up to 300 characters;
--                                 null = the line built into the app
--
-- rsvp_invitation gains both, but only fills them in for a guest whose
-- rsvp_status is 'declined': for everyone else they come back false and null,
-- so the note never reaches a page it isn't for. The return type changes, so
-- a drop and a re-create, with the grant restated. The body is otherwise
-- 20261006's.
--
-- No new policy: events_update already limits writes to the owner and admins,
-- who edit the rest of this card.
--
-- Safe to re-run.

begin;

-- ------------------------------------------------------------------
-- 1. The setting
-- ------------------------------------------------------------------

alter table public.events add column if not exists declined_note_enabled boolean not null default true;
alter table public.events add column if not exists declined_note         text;

do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.events'::regclass and conname = 'events_declined_note_len') then
    alter table public.events add constraint events_declined_note_len
      check (declined_note is null or char_length(declined_note) <= 300);
  end if;
end $$;

comment on column public.events.declined_note_enabled is
  'Locked invitation: show a line to guests who declined, above their ceremony details.';
comment on column public.events.declined_note is
  'That line''s wording. Null = the wording built into the app.';

-- 20261023's comment predates the {{stay}} placeholder.
comment on column public.events.details_message is
  'WhatsApp "event details" message wording. Placeholders: {{name}} {{ceremonies}} {{events}} {{stay}} {{couple}}. Null = built-in wording.';

-- ------------------------------------------------------------------
-- 2. What the guest page reads
-- ------------------------------------------------------------------

drop function if exists public.rsvp_invitation(uuid);
create function public.rsvp_invitation(p_token uuid)
returns table (
  event_name        text,
  couple_names      text,
  date_line         text,
  tagline           text,
  hero_image_url    text,
  music_url         text,
  music_title       text,
  gate_enabled      boolean,
  wedding_date      date,
  location          text,
  contact_name      text,
  contact_phone     text,
  contact_whatsapp  boolean,
  transport_phone   text,
  transport_note    text,
  rsvp_open         boolean,
  reply_by          date,
  contacts          jsonb,
  max_party         smallint,
  stay_from         date,
  stay_to           date,
  declined_note_on  boolean,
  declined_note     text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select e.name,
         e.couple_names,
         e.invite_date_line,
         e.invite_tagline,
         coalesce(
           nullif(case when (e.hero_image_by_category ->> g.category) ~ '^https://'
                       then e.hero_image_by_category ->> g.category end, ''),
           e.hero_image_url
         ),
         e.music_url,
         e.music_title,
         e.invite_gate_enabled,
         e.wedding_date,
         e.location,
         e.invite_contact_name,
         e.invite_contact_phone,
         e.invite_contact_whatsapp,
         e.transport_contact_phone,
         e.transport_guest_note,
         e.rsvp_open,
         e.rsvp_reply_by,
         e.invite_contacts,
         e.rsvp_max_party,
         e.stay_window_start,
         e.stay_window_end,
         (coalesce(g.rsvp_status, '') = 'declined' and e.declined_note_enabled),
         case when g.rsvp_status = 'declined' then e.declined_note end
  from public.guests g
  join public.events e on e.id = g.event_id
  where g.rsvp_token = p_token;
$$;

revoke all on function public.rsvp_invitation(uuid) from public, anon;
grant execute on function public.rsvp_invitation(uuid) to anon, authenticated;

commit;

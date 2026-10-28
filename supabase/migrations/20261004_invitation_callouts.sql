-- What a guest can do from their invitation: reply, book a cab, call someone
-- ------------------------------------------------------------------
-- The guest page used to give a guest no way to reach the family, no date to
-- reply by, and no way for the family to stop taking replies once the
-- caterer's numbers are locked. These are set from the deck's Invitation tab
-- and shown as call-outs under the hero.
--
--   events.invite_contact_name      who guests should call ("Mamu", "Rina")
--   events.invite_contact_phone     their number, as typed
--   events.invite_contact_whatsapp  whether to offer WhatsApp beside Call
--   events.transport_contact_phone  a separate number for cabs (optional —
--                                   the guest page falls back to the contact)
--   events.transport_guest_note     one line shown on the cab call-out
--   events.rsvp_open                off, and rsvp_submit refuses every reply
--   events.rsvp_reply_by            shown to guests; not enforced — the
--                                   switch above is the one gate
--
-- All covered by the existing events_update policy (admins and the owner).
-- The guest page reads them through rsvp_invitation, which is re-created with
-- the extra columns. rsvp_submit keeps its signature (and so its grants) and
-- gains one guard.
--
-- Safe to re-run.

begin;

-- ------------------------------------------------------------------
-- 1. The settings
-- ------------------------------------------------------------------

alter table public.events add column if not exists invite_contact_name      text;
alter table public.events add column if not exists invite_contact_phone     text;
alter table public.events add column if not exists invite_contact_whatsapp  boolean not null default true;
alter table public.events add column if not exists transport_contact_phone  text;
alter table public.events add column if not exists transport_guest_note     text;
alter table public.events add column if not exists rsvp_open                boolean not null default true;
alter table public.events add column if not exists rsvp_reply_by            date;

-- A phone number goes into a tel: link on every guest's page, so it is held
-- to digits and the usual punctuation — nothing that could become a URL.
do $$
begin
  if not exists (select 1 from pg_constraint
                 where conrelid = 'public.events'::regclass and conname = 'events_invite_contact_phone_shape') then
    alter table public.events add constraint events_invite_contact_phone_shape
      check (invite_contact_phone is null or invite_contact_phone ~ '^\+?[0-9 ()-]{7,20}$');
  end if;
  if not exists (select 1 from pg_constraint
                 where conrelid = 'public.events'::regclass and conname = 'events_transport_contact_phone_shape') then
    alter table public.events add constraint events_transport_contact_phone_shape
      check (transport_contact_phone is null or transport_contact_phone ~ '^\+?[0-9 ()-]{7,20}$');
  end if;
  if not exists (select 1 from pg_constraint
                 where conrelid = 'public.events'::regclass and conname = 'events_transport_guest_note_length') then
    alter table public.events add constraint events_transport_guest_note_length
      check (transport_guest_note is null or length(transport_guest_note) <= 160);
  end if;
  if not exists (select 1 from pg_constraint
                 where conrelid = 'public.events'::regclass and conname = 'events_invite_contact_name_length') then
    alter table public.events add constraint events_invite_contact_name_length
      check (invite_contact_name is null or length(invite_contact_name) <= 60);
  end if;
end $$;

-- ------------------------------------------------------------------
-- 2. What the guest page reads
-- ------------------------------------------------------------------
-- Same as 20260927 plus seven columns. The return type changes, so a drop
-- and a re-create, and the grant is restated below. Still derived from the
-- guest row behind the token and nothing the caller passes.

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
  reply_by          date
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
         e.rsvp_reply_by
  from public.guests g
  join public.events e on e.id = g.event_id
  where g.rsvp_token = p_token;
$$;

revoke all on function public.rsvp_invitation(uuid) from public, anon;
grant execute on function public.rsvp_invitation(uuid) to anon, authenticated;

-- ------------------------------------------------------------------
-- 3. Closing replies
-- ------------------------------------------------------------------
-- The body is 20260906's, unchanged, with one guard after the token lookup.
-- The switch has to live here and not only on the page: a closed form is just
-- HTML, and the function is callable from anywhere the link is.

create or replace function public.rsvp_submit(
  p_token          uuid,
  p_status         text,
  p_attending      integer,
  p_events         text[],
  p_accommodation  boolean,
  p_arrival        date,
  p_departure      date,
  p_plate          text,
  p_message        text
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id        text;
  v_allowed   text[];
  v_events    text[];
  v_far       boolean;
  v_attending integer;
  v_accom     boolean;
  v_open      boolean;
begin
  if p_status is null or p_status not in ('confirmed', 'declined') then
    raise exception 'RSVP status must be confirmed or declined';
  end if;

  select g.id, coalesce(g.events_invited, '{}'), coalesce(g.out_of_station, false), coalesce(e.rsvp_open, true)
    into v_id, v_allowed, v_far, v_open
  from public.guests g
  join public.events e on e.id = g.event_id
  where g.rsvp_token = p_token;

  if v_id is null then
    return false;                       -- unknown/retired link; caller shows "not found"
  end if;

  if not v_open then
    raise exception 'Replies to this invitation have closed' using errcode = 'P0001';
  end if;

  -- A guest can only ever narrow what they were invited to, never widen it.
  v_events := array(
    select e from unnest(coalesce(p_events, '{}'::text[])) as e where e = any (v_allowed)
  );

  -- Optional: null means "they didn't say". Five is the ceiling per invitation.
  v_attending := case when p_attending is null then null else least(greatest(p_attending, 1), 5) end;
  -- Only guests we marked as travelling in are offered a room at all.
  v_accom := coalesce(p_accommodation, false) and v_far;

  if p_status = 'declined' then
    update public.guests
       set rsvp_status          = 'declined',
           rsvp_attending_count = 0,
           accommodation_needed = false,
           arrival_date         = null,
           departure_date       = null,
           rsvp_message         = nullif(left(coalesce(p_message, ''), 500), ''),
           rsvp_submitted_at    = now()
     where id = v_id;
  else
    update public.guests
       set rsvp_status          = 'confirmed',
           rsvp_attending_count = v_attending,
           accommodation_needed = v_accom,
           arrival_date         = case when v_accom then p_arrival else null end,
           departure_date       = case when v_accom then p_departure else null end,
           plate_preference     = nullif(left(coalesce(p_plate, ''), 60), ''),
           rsvp_message         = nullif(left(coalesce(p_message, ''), 500), ''),
           rsvp_submitted_at    = now()
     where id = v_id;

    -- Store the guest's own event picks without letting them add new ones.
    if array_length(v_events, 1) is not null then
      update public.guests set events_invited = v_events where id = v_id;
    end if;
  end if;

  return true;
end;
$$;

-- Replaced in place, which keeps its grants; restated anyway.
grant execute on function public.rsvp_submit(uuid, text, integer, text[], boolean, date, date, text, text) to anon, authenticated;

commit;

-- How many per invitation, and when guests can stay — set per wedding
-- ------------------------------------------------------------------
-- Both were written into the guest page: five people per invitation, and
-- room dates between 8 and 16 December. Changing either meant a deploy, and
-- neither was checked on the server (the dates not at all, the five only as a
-- literal inside rsvp_submit). They become settings on the wedding, edited
-- under Invitation → What guests can do, and enforced here.
--
--   events.rsvp_max_party     1–10, default 5 — the ceiling on "how many of
--                             you are coming", and on the cab form's picker
--   events.stay_window_start  first night a guest may ask a room for
--   events.stay_window_end    last day they may leave; either may be null,
--                             which means no limit that side
--
-- On the way in — and only then — each wedding's window is set from its own
-- ceremonies: two days before the first to three days after the last, which
-- is exactly the 8–16 December the page had for a 10–13 December wedding.
-- A wedding with no ceremony dates is left open.
--
-- rsvp_invitation gains max_party, stay_from and stay_to. rsvp_submit keeps
-- its signature (and so its grants) and gains the three checks.
--
-- Safe to re-run.

begin;

-- ------------------------------------------------------------------
-- 1. The settings
-- ------------------------------------------------------------------

alter table public.events add column if not exists rsvp_max_party smallint not null default 5;
alter table public.events add column if not exists stay_window_end date;

do $$
begin
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'events' and column_name = 'stay_window_start'
  ) then
    alter table public.events add column stay_window_start date;

    update public.events e
       set stay_window_start = s.first_day - 2,
           stay_window_end   = s.last_day + 3
      from (
        select t.owner_event_id as event_id, min(t.event_date) as first_day, max(t.event_date) as last_day
        from public.timeline_events t
        where t.event_date is not null
        group by t.owner_event_id
      ) s
     where s.event_id = e.id;
  end if;

  if not exists (select 1 from pg_constraint
                 where conrelid = 'public.events'::regclass and conname = 'events_rsvp_max_party_range') then
    alter table public.events add constraint events_rsvp_max_party_range
      check (rsvp_max_party between 1 and 10);
  end if;
  if not exists (select 1 from pg_constraint
                 where conrelid = 'public.events'::regclass and conname = 'events_stay_window_order') then
    alter table public.events add constraint events_stay_window_order
      check (stay_window_start is null or stay_window_end is null or stay_window_end >= stay_window_start);
  end if;
end $$;

-- ------------------------------------------------------------------
-- 2. What the guest page reads
-- ------------------------------------------------------------------
-- 20261005's columns plus three. The return type changes, so a drop and a
-- re-create, and the grant is restated.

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
  stay_to           date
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
         e.stay_window_end
  from public.guests g
  join public.events e on e.id = g.event_id
  where g.rsvp_token = p_token;
$$;

revoke all on function public.rsvp_invitation(uuid) from public, anon;
grant execute on function public.rsvp_invitation(uuid) to anon, authenticated;

-- ------------------------------------------------------------------
-- 3. Enforcing them
-- ------------------------------------------------------------------
-- The body is 20261004's. The headcount ceiling comes from the wedding, and
-- a room's dates must make sense and fall inside its window — the page says
-- all of this under the fields first; this is for anything that skips it.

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
  v_max       integer;
  v_from      date;
  v_to        date;
begin
  if p_status is null or p_status not in ('confirmed', 'declined') then
    raise exception 'RSVP status must be confirmed or declined';
  end if;

  select g.id, coalesce(g.events_invited, '{}'), coalesce(g.out_of_station, false), coalesce(e.rsvp_open, true),
         coalesce(e.rsvp_max_party, 5), e.stay_window_start, e.stay_window_end
    into v_id, v_allowed, v_far, v_open, v_max, v_from, v_to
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

  -- Optional: null means "they didn't say". The wedding sets the ceiling.
  v_attending := case when p_attending is null then null else least(greatest(p_attending, 1), v_max) end;
  -- Only guests we marked as travelling in are offered a room at all.
  v_accom := coalesce(p_accommodation, false) and v_far;

  if p_status = 'confirmed' and v_accom then
    if p_arrival is not null and p_departure is not null and p_departure < p_arrival then
      raise exception 'Leaving before arriving' using errcode = 'P0001';
    end if;
    if (v_from is not null and (p_arrival < v_from or p_departure < v_from))
       or (v_to is not null and (p_arrival > v_to or p_departure > v_to)) then
      raise exception 'Those dates are outside the stay window' using errcode = 'P0001';
    end if;
  end if;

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

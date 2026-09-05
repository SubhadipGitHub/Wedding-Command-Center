-- Guest-facing RSVP portal
-- ------------------------------------------------------------------
-- Goal: each guest gets ONE unguessable link (/rsvp/<uuid>) that lets them
-- see and update only their own row. No other guest, no room/vendor/cost
-- data, and no ability to read the guests table at large.
--
-- How that is enforced: the `guests` table stays behind the existing
-- family_members RLS policies (anon can read/write nothing). The two
-- SECURITY DEFINER functions below are the only public entry points; they
-- take the token, resolve exactly one row, and return / update a fixed,
-- guest-safe column list. Nothing else is granted to the anon role.

begin;

-- 1. Per-guest token + the fields a guest is allowed to fill in themselves.
alter table public.guests
  add column if not exists rsvp_token           uuid not null default gen_random_uuid(),
  add column if not exists rsvp_attending_count integer,
  add column if not exists arrival_date         date,
  add column if not exists departure_date       date,
  add column if not exists rsvp_message         text,
  add column if not exists rsvp_submitted_at    timestamptz;

create unique index if not exists guests_rsvp_token_key on public.guests (rsvp_token);

-- 2. Read side: one guest, guest-safe columns only.
create or replace function public.rsvp_lookup(p_token uuid)
returns table (
  name                 text,
  invited_count        integer,
  events_invited       text[],
  accommodation_needed boolean,
  rsvp_status          text,
  rsvp_attending_count integer,
  arrival_date         date,
  departure_date       date,
  plate_preference     text,
  rsvp_message         text,
  rsvp_submitted_at    timestamptz
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select g.name,
         g.invited_count,
         g.events_invited,
         g.accommodation_needed,
         g.rsvp_status::text,
         g.rsvp_attending_count,
         g.arrival_date,
         g.departure_date,
         g.plate_preference,
         g.rsvp_message,
         g.rsvp_submitted_at
  from public.guests g
  where g.rsvp_token = p_token;
$$;

-- 3. Write side: same single row, whitelisted columns, validated input.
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
  v_id      text;
  v_invited integer;
  v_allowed text[];
  v_events  text[];
begin
  if p_status is null or p_status not in ('confirmed', 'declined') then
    raise exception 'RSVP status must be confirmed or declined';
  end if;

  select g.id, coalesce(g.invited_count, 1), coalesce(g.events_invited, '{}')
    into v_id, v_invited, v_allowed
  from public.guests g
  where g.rsvp_token = p_token;

  if v_id is null then
    return false;                       -- unknown/retired link; caller shows "not found"
  end if;

  -- A guest can only ever narrow what they were invited to, never widen it.
  v_events := array(
    select e from unnest(coalesce(p_events, '{}'::text[])) as e where e = any (v_allowed)
  );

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
           rsvp_attending_count = least(greatest(coalesce(p_attending, 1), 1), v_invited),
           accommodation_needed = coalesce(p_accommodation, false),
           arrival_date         = p_arrival,
           departure_date       = p_departure,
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

-- 4. Grants: anon gets these two functions and nothing else.
revoke all on function public.rsvp_lookup(uuid) from public;
revoke all on function public.rsvp_submit(uuid, text, integer, text[], boolean, date, date, text, text) from public;
grant execute on function public.rsvp_lookup(uuid) to anon, authenticated;
grant execute on function public.rsvp_submit(uuid, text, integer, text[], boolean, date, date, text, text) to anon, authenticated;

commit;

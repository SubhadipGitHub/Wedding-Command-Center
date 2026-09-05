-- Guest category + out-of-station flag, and the RSVP-form rules that follow
-- ------------------------------------------------------------------
-- 1. `category` becomes a fixed vocabulary (family / friends / colleagues /
--    others) so the RSVP page can show the matching illustration.
-- 2. `out_of_station` is set by us when the guest is created; only those
--    guests are offered accommodation on their RSVP page.
-- 3. The RSVP page no longer shows how many seats we set aside. The guest may
--    optionally say how many are coming, capped at MAX 5 per invitation,
--    independent of `invited_count` (which stays our own planning number).

begin;

alter table public.guests
  add column if not exists out_of_station boolean not null default false;

-- Existing free-text categories are folded onto the four buckets.
update public.guests
set category = case
  when category is null or btrim(category) = '' then null
  when lower(category) ~ 'famil|relat|cousin|uncle|aunt|parent|sibling|bhai|didi|mama|kaka' then 'family'
  when lower(category) ~ 'friend|buddy|bandhu' then 'friends'
  when lower(category) ~ 'colleag|office|work|team|client|deloitte|oracle' then 'colleagues'
  when lower(category) in ('family', 'friends', 'colleagues', 'others') then lower(category)
  else 'others'
end;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.guests'::regclass and conname = 'guests_category_check'
  ) then
    alter table public.guests
      add constraint guests_category_check
      check (category is null or category in ('family', 'friends', 'colleagues', 'others'));
  end if;
end $$;

-- Guests who already asked for a room must be flagged as travelling in, or the
-- RSVP page would hide the accommodation question from them on their next visit.
update public.guests
set out_of_station = true
where accommodation_needed is true and out_of_station is false;

-- Read side: two new guest-safe columns; `invited_count` is no longer part of
-- what the page shows, so it is dropped from the projection entirely.
drop function if exists public.rsvp_lookup(uuid);
create function public.rsvp_lookup(p_token uuid)
returns table (
  name                 text,
  category             text,
  out_of_station       boolean,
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
         g.category,
         g.out_of_station,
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

-- Write side: headcount is optional and capped at 5; accommodation is only
-- honoured for out-of-station guests.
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
begin
  if p_status is null or p_status not in ('confirmed', 'declined') then
    raise exception 'RSVP status must be confirmed or declined';
  end if;

  select g.id, coalesce(g.events_invited, '{}'), coalesce(g.out_of_station, false)
    into v_id, v_allowed, v_far
  from public.guests g
  where g.rsvp_token = p_token;

  if v_id is null then
    return false;                       -- unknown/retired link; caller shows "not found"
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

revoke all on function public.rsvp_lookup(uuid) from public;
grant execute on function public.rsvp_lookup(uuid) to anon, authenticated;

commit;

-- Event details, with a parent → child hierarchy
-- ------------------------------------------------------------------
-- `timeline_events` already holds one row per ceremony, keyed by the same slug
-- that appears in `guests.events_invited`. This adds the detail a guest needs
-- (venue, address, map link, times, dress code) and a `parent_event_id` so the
-- four ceremonies hang under one umbrella celebration.
--
-- Guests read these through `rsvp_events(token)` — token-gated like the rest of
-- the RSVP portal, so the page stays live: edit an event here and every guest
-- link shows the change on their next load.

begin;

alter table public.timeline_events
  add column if not exists parent_event_id text,
  add column if not exists venue_name       text,
  add column if not exists venue_address    text,
  add column if not exists venue_map_url    text,
  add column if not exists start_time       time,
  add column if not exists end_time         time,
  add column if not exists dress_code       text,
  -- `notes` stays ours; `guest_note` is the only free text guests ever see.
  add column if not exists guest_note       text,
  add column if not exists sort_order       integer not null default 0;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.timeline_events'::regclass and conname = 'timeline_events_parent_fk'
  ) then
    alter table public.timeline_events
      add constraint timeline_events_parent_fk
      foreign key (parent_event_id) references public.timeline_events (event_id) on delete set null;
  end if;
  -- One level of nesting only: an event cannot be its own parent.
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.timeline_events'::regclass and conname = 'timeline_events_parent_not_self'
  ) then
    alter table public.timeline_events
      add constraint timeline_events_parent_not_self check (parent_event_id is distinct from event_id);
  end if;
end $$;

-- The umbrella event, with the four existing ceremonies underneath it.
insert into public.timeline_events (event_id, name, event_date, notes)
values ('celebration', 'Dutta Wedding', null, 'Umbrella event — the four ceremonies hang under this.')
on conflict (event_id) do nothing;

update public.timeline_events
set parent_event_id = 'celebration'
where event_id in ('sangeet', 'haldi', 'wedding', 'reception')
  and parent_event_id is null;

-- Order the ceremonies by date so the guest page lists them chronologically.
with ordered as (
  select event_id, row_number() over (order by event_date nulls last, name) * 10 as n
  from public.timeline_events
  where parent_event_id = 'celebration'
)
update public.timeline_events t
set sort_order = ordered.n
from ordered
where t.event_id = ordered.event_id and t.sort_order = 0;

-- Guest-facing read: only the events behind this token, plus the name of the
-- umbrella event each one belongs to. No other row of any table is reachable.
drop function if exists public.rsvp_events(uuid);
create function public.rsvp_events(p_token uuid)
returns table (
  event_id      text,
  name          text,
  parent_name   text,
  event_date    text,
  start_time    text,
  end_time      text,
  venue_name    text,
  venue_address text,
  venue_map_url text,
  dress_code    text,
  guest_note    text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select e.event_id,
         e.name,
         p.name,
         e.event_date::text,
         to_char(e.start_time, 'HH24:MI'),
         to_char(e.end_time, 'HH24:MI'),
         e.venue_name,
         e.venue_address,
         e.venue_map_url,
         e.dress_code,
         e.guest_note
  from public.guests g
  join public.timeline_events e on e.event_id = any (coalesce(g.events_invited, '{}'))
  left join public.timeline_events p on p.event_id = e.parent_event_id
  where g.rsvp_token = p_token
  order by e.sort_order, e.event_date nulls last, e.name;
$$;

revoke all on function public.rsvp_events(uuid) from public;
grant execute on function public.rsvp_events(uuid) to anon, authenticated;

commit;

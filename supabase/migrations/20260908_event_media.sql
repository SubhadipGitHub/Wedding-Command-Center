-- Event photos, and a repair for invitations that point at events we never created
-- ------------------------------------------------------------------
-- Two things go wrong today and both look the same to a guest — an empty
-- invitation with no ceremonies on it:
--
--   1. `rsvp_events` may not exist yet, because 20260907 was never applied to
--      this project. The RSVP page calls it and silently renders nothing.
--   2. `rsvp_events` joins `timeline_events` on the slugs in
--      `guests.events_invited`. Those slugs came from the app's hardcoded
--      fallback list, so a guest can be invited to 'sangeet' while no row named
--      'sangeet' has ever existed. The join returns nothing.
--
-- So this file is deliberately standalone: it repeats 20260907's columns and
-- constraints (all `if not exists`), back-fills a row for every slug a guest is
-- actually invited to, and adds `hero_image_url` — the banner photo each event
-- shows on the guest's page. Running it on a project that already has 20260907
-- changes nothing but the new column and the function.

begin;

-- ---- 20260907's schema, repeated so this file stands on its own ----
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
  add column if not exists sort_order       integer not null default 0,
  -- New: a link to a hosted image. Empty is fine — the page draws an
  -- illustration for the ceremony instead, so it never looks unfinished.
  add column if not exists hero_image_url   text;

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

-- The umbrella event the ceremonies hang under.
insert into public.timeline_events (event_id, name, event_date, notes)
values ('celebration', 'Dutta Wedding', null, 'Umbrella event — the ceremonies hang under this.')
on conflict (event_id) do nothing;

-- ---- repair: every slug a guest is invited to gets a real row ----
-- Named from the slug ('wedding' → 'Wedding'); the family renames it in the
-- Events tab. Without this the guest page has nothing to show them.
insert into public.timeline_events (event_id, name)
select distinct s, initcap(replace(s, '-', ' '))
from public.guests g,
     unnest(coalesce(g.events_invited, '{}'::text[])) as s
where s <> ''
  and not exists (select 1 from public.timeline_events e where e.event_id = s)
on conflict (event_id) do nothing;

-- Only ceremonies guests are actually invited to are pulled under the umbrella —
-- a top-level event the family created on purpose is left where it is.
update public.timeline_events t
set parent_event_id = 'celebration'
where t.event_id <> 'celebration'
  and t.parent_event_id is null
  and not exists (select 1 from public.timeline_events c where c.parent_event_id = t.event_id)
  and exists (
    select 1 from public.guests g where t.event_id = any (coalesce(g.events_invited, '{}'))
  );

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
-- Recreated rather than replaced because the return type gains a column.
drop function if exists public.rsvp_events(uuid);
create function public.rsvp_events(p_token uuid)
returns table (
  event_id       text,
  name           text,
  parent_name    text,
  event_date     text,
  start_time     text,
  end_time       text,
  venue_name     text,
  venue_address  text,
  venue_map_url  text,
  dress_code     text,
  guest_note     text,
  hero_image_url text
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
         e.guest_note,
         e.hero_image_url
  from public.guests g
  join public.timeline_events e on e.event_id = any (coalesce(g.events_invited, '{}'))
  left join public.timeline_events p on p.event_id = e.parent_event_id
  where g.rsvp_token = p_token
  order by e.sort_order, e.event_date nulls last, e.name;
$$;

revoke all on function public.rsvp_events(uuid) from public;
grant execute on function public.rsvp_events(uuid) to anon, authenticated;

commit;

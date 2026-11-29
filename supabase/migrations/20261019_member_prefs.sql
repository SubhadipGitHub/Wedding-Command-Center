-- What each member wants to be woken up for
-- ------------------------------------------------------------------
-- 20261018 made the deck push reminders, ritual alerts and a morning digest.
-- Not everyone wants all of them, and nobody wants a 2 a.m. buzz about a task
-- due tomorrow. Each member now chooses, per wedding.
--
--   member_prefs (event_id, user_id, prefs jsonb)
--     prefs: { "tasks": bool, "rituals": bool, "digest": bool, "rides": bool,
--              "quiet_start": "HH:MM", "quiet_end": "HH:MM" }   (IST)
--     A missing key means on. No row at all means everything on.
--
--   member_wants(event, user, tag)   whether a push with this tag should
--     reach this member. The category is read off the tag the push already
--     carries: ride:… → rides, tasks:… → tasks, ritual:… → rituals,
--     digest:… → digest. During quiet hours only rides get through (a cab
--     at the airport can't wait for morning).
--
--   push_jobs_family / push_jobs_user / push_jobs_role are recreated with the
--   same signatures, filtered through member_wants. Every existing caller
--   (ride triggers, escalation, 20261018's jobs) picks this up unchanged.
--
-- A member reads and writes only their own row.
--
-- Safe to re-run.

begin;

create table if not exists public.member_prefs (
  event_id   uuid not null references public.events(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  prefs      jsonb not null default '{}'::jsonb check (jsonb_typeof(prefs) = 'object'),
  updated_at timestamptz not null default now(),
  primary key (event_id, user_id)
);
create index if not exists member_prefs_user_idx on public.member_prefs (user_id);

alter table public.member_prefs enable row level security;
revoke all on table public.member_prefs from anon;
grant select, insert, update, delete on table public.member_prefs to authenticated;
drop policy if exists member_prefs_own on public.member_prefs;
create policy member_prefs_own on public.member_prefs for all to authenticated
  using (user_id = (select auth.uid()) and public.can_read_event(event_id))
  with check (user_id = (select auth.uid()) and public.can_read_event(event_id));

drop trigger if exists member_prefs_touch_updated_at on public.member_prefs;
create trigger member_prefs_touch_updated_at before update on public.member_prefs
  for each row execute function public.touch_updated_at();

create or replace function public.member_wants(p_event uuid, p_user uuid, p_tag text)
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_prefs jsonb;
  v_cat   text;
  v_now   time := (now() at time zone 'Asia/Kolkata')::time;
  v_from  time;
  v_to    time;
begin
  select prefs into v_prefs from public.member_prefs where event_id = p_event and user_id = p_user;
  if v_prefs is null then
    return true;
  end if;
  v_cat := case
    when p_tag like 'ride:%'   then 'rides'
    when p_tag like 'tasks:%'  then 'tasks'
    when p_tag like 'ritual:%' then 'rituals'
    when p_tag like 'digest:%' then 'digest'
    else null
  end;
  if v_cat is not null and (v_prefs ->> v_cat) = 'false' then
    return false;
  end if;
  -- Quiet hours; they may wrap midnight (22:00 → 07:00). Rides still ring.
  if coalesce(v_cat, '') <> 'rides'
     and (v_prefs ->> 'quiet_start') ~ '^\d{2}:\d{2}$' and (v_prefs ->> 'quiet_end') ~ '^\d{2}:\d{2}$' then
    v_from := (v_prefs ->> 'quiet_start')::time;
    v_to := (v_prefs ->> 'quiet_end')::time;
    if (v_from < v_to and v_now >= v_from and v_now < v_to)
       or (v_from > v_to and (v_now >= v_from or v_now < v_to)) then
      return false;
    end if;
  end if;
  return true;
end;
$$;
revoke all on function public.member_wants(uuid, uuid, text) from public, anon, authenticated;

create or replace function public.push_jobs_family(
  p_event uuid, p_title text, p_body text, p_tag text
) returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'endpoint', s.endpoint,
           'keys',     jsonb_build_object('p256dh', s.p256dh, 'auth', s.auth),
           'title',    p_title,
           'body',     p_body,
           'url',      '/',
           'tag',      p_tag
         )), '[]'::jsonb)
    from public.push_subscriptions s
   where s.audience = 'FAMILY' and s.event_id = p_event
     and public.member_wants(p_event, s.user_id, p_tag);
$$;
revoke all on function public.push_jobs_family(uuid, text, text, text) from public, anon, authenticated;

create or replace function public.push_jobs_user(
  p_event uuid, p_user uuid, p_title text, p_body text, p_tag text, p_url text default '/'
) returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'endpoint', s.endpoint,
           'keys',     jsonb_build_object('p256dh', s.p256dh, 'auth', s.auth),
           'title',    p_title,
           'body',     p_body,
           'url',      coalesce(p_url, '/'),
           'tag',      p_tag
         )), '[]'::jsonb)
    from public.push_subscriptions s
   where s.audience = 'FAMILY' and s.event_id = p_event and s.user_id = p_user
     and public.member_wants(p_event, p_user, p_tag);
$$;
revoke all on function public.push_jobs_user(uuid, uuid, text, text, text, text) from public, anon, authenticated;

create or replace function public.push_jobs_role(
  p_event uuid, p_roles text[], p_title text, p_body text, p_tag text, p_url text default '/'
) returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'endpoint', s.endpoint,
           'keys',     jsonb_build_object('p256dh', s.p256dh, 'auth', s.auth),
           'title',    p_title,
           'body',     p_body,
           'url',      coalesce(p_url, '/'),
           'tag',      p_tag
         )), '[]'::jsonb)
    from public.push_subscriptions s
    join public.event_members m on m.user_id = s.user_id and m.event_id = s.event_id
   where s.audience = 'FAMILY' and s.event_id = p_event and m.role = any (p_roles)
     and public.member_wants(p_event, s.user_id, p_tag);
$$;
revoke all on function public.push_jobs_role(uuid, text[], text, text, text, text) from public, anon, authenticated;

commit;

-- Somewhere to keep a push subscription
-- ------------------------------------------------------------------
-- Every alert this app raises today is produced by an open tab: a poll fetches
-- a list, `useChangeAlerts` diffs it, and the bell rings. Close the tab and
-- nothing happens at all — which is exactly backwards for the one surface that
-- matters most, because a driver's phone is in a pocket with the screen off and
-- that is its normal state, not an edge case.
--
-- Reaching it needs a Web Push subscription: a URL the browser's push service
-- hands out, plus two keys to encrypt to. This migration is the place they are
-- kept and the three ways they get there. Nothing here sends anything; that is
-- `app/api/push/route.ts`, and the trigger that calls it lands separately in
-- 20260923 so this file can be applied whenever.
--
-- **One browser has one subscription, not one per surface.** There is a single
-- service worker at scope `/`, so the deck, a driver's console and a guest's
-- invitation opened in the same browser all share one endpoint. Hence the
-- primary key on (endpoint, audience) rather than on endpoint alone: a phone
-- signed in as a driver *and* left open on the family's deck is subscribed
-- twice, correctly, and hears about both.

begin;

-- ------------------------------------------------------------------
-- 1. The table
-- ------------------------------------------------------------------
create table if not exists public.push_subscriptions (
  endpoint     text not null,
  audience     text not null check (audience in ('DRIVER', 'GUEST', 'FAMILY')),

  -- The two halves of the keying material the push service needs. Useless on
  -- their own: they encrypt *to* the endpoint, they do not authorise anything.
  p256dh       text not null,
  auth         text not null,

  -- Exactly one of these is set, according to `audience`. Every one cascades,
  -- so deleting a driver or a guest takes their subscriptions with them rather
  -- than leaving rows that push into the void.
  driver_id    uuid references public.drivers(driver_id) on delete cascade,
  guest_id     text references public.guests(id)         on delete cascade,
  user_id      uuid references auth.users(id)            on delete cascade,
  -- Always set. The trigger fans out per event, and it is what lets a family
  -- member subscribed to two weddings hear only about the right one.
  event_id     uuid not null references public.events(id) on delete cascade,

  created_at   timestamptz not null default now(),
  -- Refreshed every time the surface confirms the subscription is still live,
  -- which is how a dead row is eventually told apart from a quiet one.
  last_seen_at timestamptz not null default now(),

  primary key (endpoint, audience),

  -- The audience decides which column must be filled. Without this a row can
  -- claim to be a driver's and carry a guest id, and the fan-out would silently
  -- match nobody.
  constraint push_subscriptions_subject_matches_audience check (
    case audience
      when 'DRIVER' then driver_id is not null and guest_id is null and user_id is null
      when 'GUEST'  then guest_id  is not null and driver_id is null and user_id is null
      when 'FAMILY' then user_id   is not null and driver_id is null and guest_id is null
    end
  )
);

create index if not exists push_subscriptions_driver_idx on public.push_subscriptions (driver_id) where driver_id is not null;
create index if not exists push_subscriptions_guest_idx  on public.push_subscriptions (guest_id)  where guest_id  is not null;
create index if not exists push_subscriptions_family_idx on public.push_subscriptions (event_id)  where audience = 'FAMILY';

-- ------------------------------------------------------------------
-- 2. Nobody reaches this table directly
-- ------------------------------------------------------------------
-- RLS on with *no policies at all*, which in Postgres means every row is
-- invisible and every write refused for anyone not bypassing RLS. The four
-- definer functions below are the only way in.
--
-- This is deliberately stricter than `ride_declines`, which at least has a
-- read policy. There is nothing here a person should ever read: a subscription
-- endpoint is a capability — anyone holding one can push a notification to that
-- phone — so the useful posture is that not even its owner can list it back.
alter table public.push_subscriptions enable row level security;

revoke all on table public.push_subscriptions from anon, authenticated;

-- ------------------------------------------------------------------
-- 3. Housekeeping
-- ------------------------------------------------------------------
-- Called from the saves below rather than from a schedule, because `pg_cron` is
-- not enabled on this project and this table will never be big enough to
-- justify enabling it. A browser that has not confirmed its subscription in
-- three months either revoked it or was reinstalled; either way pushing to it
-- is a request that will never be delivered.
create or replace function public.push_prune_stale()
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  delete from public.push_subscriptions
   where last_seen_at < now() - interval '90 days';
$$;

-- ------------------------------------------------------------------
-- 4. Getting one in
-- ------------------------------------------------------------------
-- Three functions rather than one, because there are three different proofs of
-- who you are and no single argument list expresses all of them. Each follows
-- the convention its surface already uses: `driver_*` takes a session token,
-- `rsvp_*` takes the guest's link token, `admin_*` checks event membership.
--
-- All three upsert on (endpoint, audience). A phone whose driver signs out and
-- another signs in re-uses the same endpoint, and the row must follow the
-- person now holding it rather than accumulating.

create or replace function public.driver_save_push_subscription(
  p_session  uuid,
  p_endpoint text,
  p_p256dh   text,
  p_auth     text
) returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_driver uuid;
  v_event  uuid;
begin
  select d.driver_id, d.event_id into v_driver, v_event
    from public.drivers d
   where d.driver_id = public.driver_from_session(p_session);
  if v_driver is null then
    return false;
  end if;

  if coalesce(p_endpoint, '') = '' or coalesce(p_p256dh, '') = '' or coalesce(p_auth, '') = '' then
    return false;
  end if;

  insert into public.push_subscriptions (endpoint, audience, p256dh, auth, driver_id, event_id)
  values (p_endpoint, 'DRIVER', p_p256dh, p_auth, v_driver, v_event)
  on conflict (endpoint, audience) do update
    set p256dh       = excluded.p256dh,
        auth         = excluded.auth,
        driver_id    = excluded.driver_id,
        guest_id     = null,
        user_id      = null,
        event_id     = excluded.event_id,
        last_seen_at = now();

  perform public.push_prune_stale();
  return true;
end;
$$;

create or replace function public.rsvp_save_push_subscription(
  p_token    uuid,
  p_endpoint text,
  p_p256dh   text,
  p_auth     text
) returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_guest text;
  v_event uuid;
begin
  -- Not gated on rsvp_status. The console only offers the switch to a guest who
  -- is coming, but a guest who accepts, subscribes and later changes their mind
  -- should have their subscription go quiet on its own — cancelling their rides
  -- does that — rather than have this call start failing.
  select g.id, g.event_id into v_guest, v_event
    from public.guests g
   where g.rsvp_token = p_token;
  if v_guest is null then
    return false;
  end if;

  if coalesce(p_endpoint, '') = '' or coalesce(p_p256dh, '') = '' or coalesce(p_auth, '') = '' then
    return false;
  end if;

  insert into public.push_subscriptions (endpoint, audience, p256dh, auth, guest_id, event_id)
  values (p_endpoint, 'GUEST', p_p256dh, p_auth, v_guest, v_event)
  on conflict (endpoint, audience) do update
    set p256dh       = excluded.p256dh,
        auth         = excluded.auth,
        guest_id     = excluded.guest_id,
        driver_id    = null,
        user_id      = null,
        event_id     = excluded.event_id,
        last_seen_at = now();

  perform public.push_prune_stale();
  return true;
end;
$$;

create or replace function public.admin_save_push_subscription(
  p_event    uuid,
  p_endpoint text,
  p_p256dh   text,
  p_auth     text
) returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- `coalesce(..., false)` is not decoration. `event_role()` returns NULL for
  -- somebody who is not a member, `NULL in (...)` is NULL, and `not NULL` is
  -- NULL — so the bare `if not public.can_write_event(...)` guard falls
  -- straight through for exactly the stranger it is meant to stop. That hole
  -- was found and closed across this schema once already; it is not being
  -- reopened here.
  if not coalesce(public.can_write_event(p_event), false) then
    return false;
  end if;

  if auth.uid() is null then
    return false;
  end if;

  if coalesce(p_endpoint, '') = '' or coalesce(p_p256dh, '') = '' or coalesce(p_auth, '') = '' then
    return false;
  end if;

  insert into public.push_subscriptions (endpoint, audience, p256dh, auth, user_id, event_id)
  values (p_endpoint, 'FAMILY', p_p256dh, p_auth, auth.uid(), p_event)
  on conflict (endpoint, audience) do update
    set p256dh       = excluded.p256dh,
        auth         = excluded.auth,
        user_id      = excluded.user_id,
        driver_id    = null,
        guest_id     = null,
        event_id     = excluded.event_id,
        last_seen_at = now();

  perform public.push_prune_stale();
  return true;
end;
$$;

-- ------------------------------------------------------------------
-- 5. Getting one out
-- ------------------------------------------------------------------
-- Deliberately unauthenticated, and that is not an oversight. A push endpoint
-- *is* the credential — holding one is what lets you push to that browser — so
-- presenting it is sufficient proof to have it forgotten, and the only thing
-- this can do is stop notifications reaching a phone that asked to stop.
--
-- It also has to work at the exact moment nothing else does: a reader turning
-- the switch off, or a browser expiring a subscription, may have no driver
-- session and no guest token to hand.
--
-- `p_audience` matters because one browser has one endpoint across all three
-- surfaces. A family member who is also a guest, or anyone testing, would
-- otherwise find that turning alerts off on the deck silenced their driver
-- console too. Each surface forgets only its own row; null forgets the lot,
-- which is what a genuinely dead endpoint deserves.
drop function if exists public.push_forget(text);

create or replace function public.push_forget(p_endpoint text, p_audience text default null)
returns integer
language sql
security definer
set search_path = public, pg_temp
as $$
  with gone as (
    delete from public.push_subscriptions
     where endpoint = p_endpoint
       and (p_audience is null or audience = p_audience)
    returning 1
  )
  select count(*)::integer from gone;
$$;

-- ------------------------------------------------------------------
-- 6. Grants
-- ------------------------------------------------------------------
revoke all on function public.driver_save_push_subscription(uuid, text, text, text) from public, anon;
revoke all on function public.rsvp_save_push_subscription(uuid, text, text, text)   from public, anon;
revoke all on function public.admin_save_push_subscription(uuid, text, text, text)  from public, anon;
revoke all on function public.push_forget(text, text) from public, anon;

grant execute on function public.driver_save_push_subscription(uuid, text, text, text) to anon, authenticated;
grant execute on function public.rsvp_save_push_subscription(uuid, text, text, text)   to anon, authenticated;
grant execute on function public.push_forget(text, text) to anon, authenticated;

-- The family's is the one that needs a real account behind it.
grant execute on function public.admin_save_push_subscription(uuid, text, text, text) to authenticated;

-- Internal: called only by the functions above.
revoke all on function public.push_prune_stale() from public, anon, authenticated;

commit;

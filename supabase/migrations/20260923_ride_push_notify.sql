-- Actually sending the thing
-- ------------------------------------------------------------------
-- 20260922 built somewhere to keep a push subscription. This is what raises
-- one: a trigger on `rides` that works out who ought to hear about a change and
-- posts them to `app/api/push/route.ts`, which does the encrypting and sending.
--
-- **Apply this last.** It needs three things already true: the route deployed,
-- the VAPID keys set on Vercel, and the two secrets below in Vault. Applied
-- early it posts into a 404 and nothing happens — harmless, but pointless.
--
-- The trigger gathers the subscription rows itself and puts them in the request
-- body, so the route holds no database credentials of any kind. That is the
-- whole reason for the split: the sender needs a VAPID private key, and giving
-- it a service-role key as well would make one leaked environment variable into
-- read access over every guest, driver and ride.
--
-- **A push can never break a dispatch.** The trigger is AFTER, and its entire
-- body sits in a block that swallows every exception. `net.http_post` is
-- already asynchronous — it queues a row and returns — but a null dereference
-- while building a payload would otherwise abort the statement that provoked
-- it. This app has already had one bug where a ride silently reached no driver;
-- the layer whose job is to tell people things is not allowed to cause the
-- next one.

begin;

-- Outbound HTTP from Postgres. Queues the request and returns immediately, so
-- nothing here waits on a push service.
create extension if not exists pg_net;

-- ------------------------------------------------------------------
-- 1. Where to post, and the secret to post with
-- ------------------------------------------------------------------
-- Both live in Vault rather than in this file, for the obvious reason, and are
-- read fresh on each call so rotating either one needs no migration.
--
-- Set them once with:
--   select vault.create_secret('https://<site>/api/push', 'push_endpoint_url');
--   select vault.create_secret('<the same value as PUSH_SHARED_SECRET>', 'push_shared_secret');
--
-- Until they exist this returns quietly. A wedding where notifications are not
-- configured yet should behave exactly like one where nothing happened, not
-- like one that is broken.
create or replace function public.push_dispatch(p_jobs jsonb)
returns void
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_url    text;
  v_secret text;
begin
  if p_jobs is null or jsonb_array_length(p_jobs) = 0 then
    return;
  end if;

  select decrypted_secret into v_url
    from vault.decrypted_secrets where name = 'push_endpoint_url';
  select decrypted_secret into v_secret
    from vault.decrypted_secrets where name = 'push_shared_secret';

  if v_url is null or v_secret is null then
    return;
  end if;

  perform net.http_post(
    url     := v_url,
    body    := jsonb_build_object('notifications', p_jobs),
    headers := jsonb_build_object(
                 'Content-Type', 'application/json',
                 'x-push-secret', v_secret
               ),
    timeout_milliseconds := 8000
  );
end;
$$;

-- ------------------------------------------------------------------
-- 2. Who hears about it
-- ------------------------------------------------------------------
-- Three small builders rather than one with a mode argument: each has a
-- genuinely different join, and the `url` each produces is the whole point —
-- tapping a notification has to land on the reader's own page, which for a
-- driver and a guest means their token.

create or replace function public.push_jobs_driver(
  p_driver uuid, p_title text, p_body text, p_tag text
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
           'url',      '/drive/' || d.driver_token,
           'tag',      p_tag
         )), '[]'::jsonb)
    from public.push_subscriptions s
    join public.drivers d on d.driver_id = s.driver_id
   where s.audience = 'DRIVER' and s.driver_id = p_driver;
$$;

create or replace function public.push_jobs_ride_guests(
  p_ride uuid, p_title text, p_body text, p_tag text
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
           'url',      '/rsvp/' || g.rsvp_token,
           'tag',      p_tag
         )), '[]'::jsonb)
    from public.push_subscriptions s
    join public.guests g on g.id = s.guest_id
   where s.audience = 'GUEST'
     and s.guest_id in (select rg.guest_id from public.ride_guests rg where rg.ride_id = p_ride);
$$;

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
   where s.audience = 'FAMILY' and s.event_id = p_event;
$$;

-- ------------------------------------------------------------------
-- 3. The trigger
-- ------------------------------------------------------------------
-- The titles and bodies deliberately mirror what the in-app feed already says
-- for the same events (`RsvpForm.tsx`, `DriverConsole.tsx`, `useDeckAlerts.ts`),
-- and the tags are the exact notice ids those files dedupe on. That matters
-- when the app happens to be open: the service worker's notification and the
-- one the page raises collapse into a single line in the tray rather than
-- telling the reader the same thing twice.
create or replace function public.rides_push_notify()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_jobs       jsonb := '[]'::jsonb;
  v_when       text;
  v_pickup     text;
  v_driver     text;
  v_old_driver text;
  v_guests     text;
begin
  -- Everything the wording needs, gathered once. IST because that is where the
  -- wedding is and where every person reading this notification will be.
  v_when := to_char(new.scheduled_time at time zone 'Asia/Kolkata', 'DD Mon, HH24:MI');

  select l.name into v_pickup
    from public.authorized_locations l where l.id = new.pickup_location_id;
  select d.name into v_driver
    from public.drivers d where d.driver_id = new.driver_id;
  select string_agg(g.name, ', ' order by g.name) into v_guests
    from public.ride_guests rg
    join public.guests g on g.id = rg.guest_id
   where rg.ride_id = new.ride_id;

  if tg_op = 'INSERT' then
    -- A guest has just booked. Only the family needs to know; the guest is
    -- looking at the screen that did it.
    v_jobs := v_jobs || public.push_jobs_family(
      new.event_id,
      'New cab request',
      coalesce(v_guests, 'A guest') || ' · ' || v_when || coalesce(' · ' || v_pickup, ''),
      'ride:' || new.ride_id || ':new'
    );

  else
    select d.name into v_old_driver
      from public.drivers d where d.driver_id = old.driver_id;

    -- Somebody has been given this trip.
    if new.driver_id is not null and new.driver_id is distinct from old.driver_id then
      v_jobs := v_jobs || public.push_jobs_driver(
        new.driver_id,
        'New trip assigned',
        v_when || coalesce(' · ' || v_pickup, '') || coalesce(' · ' || v_guests, ''),
        'ride:' || new.ride_id || ':new'
      );

      v_jobs := v_jobs || public.push_jobs_ride_guests(
        new.ride_id,
        -- "New driver" only if somebody actually handed this trip back, which
        -- is exactly what a `ride_declines` row records.
        --
        -- The tempting test — `old.status = 'PENDING_DISPATCH'` — is wrong, and
        -- wrong on the commonest path of all: every ride is created
        -- PENDING_DISPATCH and stays there until dispatch picks a car, so the
        -- *first* driver a guest is ever given would arrive announced as their
        -- replacement, implying a driver dropped out when none had.
        case when exists (
               select 1 from public.ride_declines dc where dc.ride_id = new.ride_id
             ) then 'You have a new driver' else 'Driver assigned' end,
        coalesce(v_driver, 'A driver') || ' is taking you' || coalesce(' from ' || v_pickup, '') || ' · ' || v_when,
        'ride:' || new.ride_id || ':assigned:' || coalesce(v_driver, '?')
      );
    end if;

    if new.status is distinct from old.status then
      if new.status = 'EN_ROUTE' then
        v_jobs := v_jobs || public.push_jobs_ride_guests(
          new.ride_id,
          'Your driver is on the way',
          coalesce(v_driver, 'Your driver') || ' is coming to '
            || coalesce(v_pickup, 'your pickup point') || '. Have your PIN ready.',
          'ride:' || new.ride_id || ':en-route'
        );

      elsif new.status = 'PENDING_DISPATCH' and old.status in ('SCHEDULED', 'EN_ROUTE') then
        -- Their driver handed it back. The booking is intact and dispatch is
        -- already looking; silence here leaves a guest at arrivals watching a
        -- name quietly change, or not watching at all.
        v_jobs := v_jobs || public.push_jobs_ride_guests(
          new.ride_id,
          'We''re finding you another car',
          'Your booking is safe — your driver couldn''t make it, so we''re assigning someone else.',
          'ride:' || new.ride_id || ':redispatch:' || coalesce(v_old_driver, '?')
        );

      elsif new.status = 'CANCELLED' then
        v_jobs := v_jobs || public.push_jobs_ride_guests(
          new.ride_id,
          'Your cab was cancelled',
          v_when || coalesce(' · ' || v_pickup, ''),
          'ride:' || new.ride_id || ':cancelled'
        );

        -- The driver who was holding it, who may already be driving to it.
        -- Read from OLD: a cancel that also clears the driver would otherwise
        -- tell nobody.
        if old.driver_id is not null then
          v_jobs := v_jobs || public.push_jobs_driver(
            old.driver_id,
            'Trip cancelled',
            v_when || coalesce(' · ' || v_pickup, '') || '. You don''t need to go.',
            'ride:' || new.ride_id || ':cancelled'
          );
        end if;
      end if;
    end if;
  end if;

  perform public.push_dispatch(v_jobs);
  return null;

exception when others then
  -- Deliberately total. Whatever went wrong building or queueing a
  -- notification, the ride write that provoked it must still stand.
  return null;
end;
$$;

drop trigger if exists rides_push_notify_trg on public.rides;
create trigger rides_push_notify_trg
  after insert or update on public.rides
  for each row execute function public.rides_push_notify();

-- ------------------------------------------------------------------
-- 4. Grants
-- ------------------------------------------------------------------
-- Every one of these is internal. They are reached only from the trigger, which
-- runs as its definer, so nothing outside the database has any business calling
-- them — and `push_dispatch` in particular would otherwise be a way to make the
-- database post arbitrary bodies to the configured URL.
revoke all on function public.push_dispatch(jsonb)                          from public, anon, authenticated;
revoke all on function public.push_jobs_driver(uuid, text, text, text)      from public, anon, authenticated;
revoke all on function public.push_jobs_ride_guests(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.push_jobs_family(uuid, text, text, text)      from public, anon, authenticated;
revoke all on function public.rides_push_notify()                           from public, anon, authenticated;

commit;

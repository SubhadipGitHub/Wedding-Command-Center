-- Driver positions on a private Realtime channel
-- ------------------------------------------------------------------
-- The family's live map used to hear drivers through a *public* Broadcast
-- channel, `drivers-live:<event_id>`, that each driver console sent to
-- directly. A public channel is open to anyone holding the anon key — it ships
-- in every page — and the event id, which every driver learns from `driver_me`.
-- Anyone with those two could watch every car in the wedding, or send `pos`
-- messages of their own and put fake cars on the family's map.
--
-- Now the database does the sending. `driver_ping` has always checked the
-- driver's session before recording a fix; it now also broadcasts that fix
-- with `realtime.send(..., private => true)` to the same topic name. A private
-- message only reaches a subscriber that joined with `private: true` and passes
-- RLS on `realtime.messages`, so:
--
--   * listening: one SELECT policy — an account that can read the event, on
--     that event's topic only. Anon has no policy, so it hears nothing.
--   * sending: no INSERT policy at all, so no browser can broadcast to a
--     private channel. `realtime.send` runs as the definer and needs none.
--
-- The console stops broadcasting from the browser and pings every 5s instead of
-- 15s (see DriverConsole.tsx), so the map still moves smoothly. The broadcast is
-- wrapped so a Realtime hiccup can never cost the durable upsert — a lost
-- nudge is covered by the map's 20s poll; a lost ping is a car off the map.
--
-- Apply before deploying the code: with this in and the old bundles live,
-- nothing breaks (the old map simply stops receiving and falls back to its
-- poll, the old console keeps sending into a public channel nobody reads).
--
-- Safe to re-run.

begin;

-- 1. driver_ping: same signature, same result, plus the private broadcast.
create or replace function public.driver_ping(
  p_session uuid,
  p_lat double precision,
  p_lng double precision,
  p_heading double precision,
  p_speed double precision
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_driver uuid;
  v_event  uuid;
begin
  v_driver := public.driver_from_session(p_session);
  if v_driver is null or p_lat is null or p_lng is null then
    return false;
  end if;

  select event_id into v_event from public.drivers where driver_id = v_driver;

  insert into public.driver_locations (driver_id, event_id, lat, lng, heading, speed, last_updated)
  values (v_driver, v_event, p_lat, p_lng, p_heading, p_speed, now())
  on conflict (driver_id) do update
    set lat = excluded.lat, lng = excluded.lng,
        heading = excluded.heading, speed = excluded.speed,
        last_updated = excluded.last_updated;

  begin
    perform realtime.send(
      jsonb_build_object(
        'driver_id', v_driver,
        'lat', p_lat,
        'lng', p_lng,
        'heading', p_heading,
        'speed', p_speed,
        'at', now()
      ),
      'pos',
      'drivers-live:' || v_event::text,
      true
    );
  exception when others then
    null;
  end;

  return true;
end;
$$;

-- create or replace keeps the existing grants; restated so the file stands alone.
revoke all on function public.driver_ping(uuid, double precision, double precision, double precision, double precision) from public, anon;
grant execute on function public.driver_ping(uuid, double precision, double precision, double precision, double precision) to anon, authenticated;

-- 2. Who may listen. The topic carries the event id after the colon; anything
--    that doesn't parse as one is refused rather than raising mid-join.
create or replace function public.driver_positions_topic_readable(p_topic text)
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_event uuid;
begin
  if p_topic is null or p_topic not like 'drivers-live:%' then
    return false;
  end if;
  begin
    v_event := substr(p_topic, length('drivers-live:') + 1)::uuid;
  exception when others then
    return false;
  end;
  return public.can_read_event(v_event);
end;
$$;

revoke all on function public.driver_positions_topic_readable(text) from public, anon;
grant execute on function public.driver_positions_topic_readable(text) to authenticated;

drop policy if exists drivers_live_read on realtime.messages;
create policy drivers_live_read on realtime.messages
  for select to authenticated
  using (
    realtime.messages.extension = 'broadcast'
    and public.driver_positions_topic_readable((select realtime.topic()))
  );

commit;

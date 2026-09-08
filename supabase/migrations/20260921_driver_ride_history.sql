-- What a driver has already done
-- ------------------------------------------------------------------
-- `driver_manifest` is a runsheet, not a record: it returns the trips still
-- ahead plus a cancellation for two hours, and everything else disappears. So
-- a driver has no way to answer "how many did I do?", "was that the airport
-- run on Friday?", or "did I actually finish that one?" — and neither has
-- anyone standing next to them.
--
-- This is the record. Pure addition: nothing existing is touched, so it can be
-- applied whenever and the tab simply appears.
--
-- **It includes the trips they handed back.** A history that quietly omits
-- them would disagree with the family's own list, which is the one thing a
-- record must not do. `outcome` carries the driver-relative meaning —
-- COMPLETED, CANCELLED, DECLINED, DROPPED — while `status` stays a real ride
-- status so the app's existing label and colour maps keep working on it. A
-- synthetic status value would have broken both, since `RIDE_STATUS_LABELS` is
-- an exhaustive Record over the union.
--
-- A ride declined and then, after a hand-reassignment, completed by the same
-- driver legitimately appears twice: those are two different things that
-- happened to them. The client keys on ride + outcome + when.

begin;

create or replace function public.driver_ride_history(
  p_session uuid,
  p_limit   integer default 40,
  -- Cursor for "show me more": pass the oldest `occurred_at` already on screen.
  p_before  timestamptz default null
)
returns table (
  ride_id          uuid,
  status           text,
  outcome          text,
  occurred_at      timestamptz,
  scheduled_time   timestamptz,
  pickup_name      text,
  dropoff_name     text,
  party_size       integer,
  guest_names      text,
  total_distance_km      numeric,
  total_duration_minutes integer,
  cancelled_by     text,
  decline_reason   text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with me as (
    select public.driver_from_session(p_session) as driver_id
  ),
  finished as (
    -- Trips that ran, or were called off while still theirs.
    select r.ride_id,
           r.status,
           case when r.status = 'COMPLETED' then 'COMPLETED' else 'CANCELLED' end as outcome,
           coalesce(r.end_time, r.cancelled_at, r.scheduled_time) as occurred_at,
           r.scheduled_time, r.party_size,
           r.total_distance_km, r.total_duration_minutes,
           r.cancelled_by,
           null::text as decline_reason,
           r.pickup_location_id, r.dropoff_location_id
      from public.rides r, me
     where r.driver_id = me.driver_id
       and r.status in ('COMPLETED', 'CANCELLED')
  ),
  handed_back as (
    -- Trips they turned down or gave up. The ride itself may since have been
    -- completed by somebody else — that is not this driver's outcome, so the
    -- decline's own kind is what is reported.
    select r.ride_id,
           r.status,
           case when dc.kind = 'DROP' then 'DROPPED' else 'DECLINED' end as outcome,
           dc.declined_at as occurred_at,
           r.scheduled_time, r.party_size,
           null::numeric as total_distance_km,
           null::integer as total_duration_minutes,
           null::text    as cancelled_by,
           dc.reason     as decline_reason,
           r.pickup_location_id, r.dropoff_location_id
      from public.ride_declines dc
      join public.rides r on r.ride_id = dc.ride_id, me
     where dc.driver_id = me.driver_id
  ),
  entries as (
    select * from finished
    union all
    select * from handed_back
  )
  select b.ride_id, b.status, b.outcome, b.occurred_at, b.scheduled_time,
         pl.name, dl.name, b.party_size,
         (select string_agg(g.name, ', ' order by g.name)
            from public.ride_guests rg
            join public.guests g on g.id = rg.guest_id
           where rg.ride_id = b.ride_id),
         b.total_distance_km, b.total_duration_minutes,
         b.cancelled_by, b.decline_reason
    from entries b
    left join public.authorized_locations pl on pl.id = b.pickup_location_id
    left join public.authorized_locations dl on dl.id = b.dropoff_location_id
   where (p_before is null or b.occurred_at < p_before)
   order by b.occurred_at desc nulls last
   -- Bounded regardless of what the caller asks for: this is a phone on a
   -- hotel wifi, and an unbounded history is a slow page for no benefit.
   limit least(greatest(coalesce(p_limit, 40), 1), 200);
$$;

-- ------------------------------------------------------------------
-- Grants
-- ------------------------------------------------------------------
-- Session-gated like every other driver_* function: the driver is derived
-- from the session token, never passed in, so this can only ever return the
-- caller's own history.
revoke all on function public.driver_ride_history(uuid, integer, timestamptz) from public, anon;
grant execute on function public.driver_ride_history(uuid, integer, timestamptz) to anon, authenticated;

commit;

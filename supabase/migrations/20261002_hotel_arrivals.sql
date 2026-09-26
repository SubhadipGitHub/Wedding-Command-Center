-- Arrivals list per hotel, live, with a private link the front desk can open
-- ------------------------------------------------------------------
-- A hotel needs to know who is arriving, in which room, for which nights, and
-- what they eat. That is already in the Rooms tab — it just had no way out of
-- the deck except somebody retyping it after every change.
--
-- One definition of the list: hotel_arrivals_list(hotel), built straight from
-- room_assignments, so the deck's Arrivals view and the hotel's own link can
-- never disagree. Everyone allotted a room at that hotel — a party through its
-- numbered room slots, or a guest assigned on their own — minus anyone who has
-- declined. Per party: the name, how many people, the rooms here (label,
-- people in it, first and last night), check-in and check-out, each member's
-- name and meal preference and whether they've confirmed, and the room notes.
--
-- What the hotel does NOT get, by the family's decision: phone numbers,
-- travel details, costs, payment, the other hotels, anything about guests not
-- staying with them. Room *notes* do go to the hotel — the deck says so next
-- to the field.
--
--   hotels.arrivals_token             the private link, /arrivals/<token>.
--                                     Unguessable; rotating it kills the old.
--   hotels.arrivals_seen_at           when the hotel last opened their link.
--   hotels.arrivals_seen_fingerprint  which version of the list they saw, so
--                                     the deck can say "changed since the
--                                     hotel last looked".
--
-- Functions:
--   hotel_arrivals_list(hotel)            internal, granted to nobody.
--   hotel_arrivals(token)                 anon. The hotel's link. Stamps seen.
--   admin_hotel_arrivals(hotel)           can_read_event. The deck's view.
--   admin_rotate_hotel_arrivals_link(h)   can_write_event. A new link.
--
-- Safe to re-run.

begin;

alter table public.hotels add column if not exists arrivals_token uuid not null default gen_random_uuid();
alter table public.hotels add column if not exists arrivals_seen_at timestamptz;
alter table public.hotels add column if not exists arrivals_seen_fingerprint text;
create unique index if not exists hotels_arrivals_token_key on public.hotels (arrivals_token);

-- 1. The list -----------------------------------------------------------------
create or replace function public.hotel_arrivals_list(p_hotel uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
  with asg as (
    -- Every room held at this hotel. A party holds its room through a numbered
    -- slot; the older per-guest path has no slot. A whole-stay assignment
    -- covers every night of its booking, a per-night one only its own date.
    select a.id,
           coalesce(a.party_id::text, 'g:' || a.guest_id) as grp,
           a.party_id,
           a.guest_id,
           coalesce(nullif(trim(a.room_label), ''),
                    case when a.slot_number is not null then 'Room ' || a.slot_number end,
                    'Room') as room,
           a.headcount,
           nullif(trim(a.notes), '') as notes,
           coalesce(a.assignment_date, b.start_date) as first_night,
           coalesce(a.assignment_date, b.end_date)   as last_night
      from public.room_assignments a
      join public.room_bookings b on b.id = a.room_booking_id
     where b.hotel_id = p_hotel
       and ((a.party_id is not null and a.slot_number is not null) or a.guest_id is not null)
  ),
  members as (
    -- Who each group stands for, declined members left out. A party's members
    -- come from guests.party_id; a guest assigned on their own is their group.
    select distinct on (x.grp, g.id)
           x.grp, g.id, g.name, g.plate_preference,
           g.rsvp_status = 'confirmed' as confirmed,
           case when g.rsvp_status = 'confirmed'
                then coalesce(g.rsvp_attending_count, g.invited_count, 1)
                else coalesce(g.invited_count, 1) end as seats
      from asg x
      join public.guests g
        on (x.party_id is not null and g.party_id = x.party_id)
        or (x.party_id is null and g.id = x.guest_id)
     where coalesce(g.rsvp_status, 'draft') <> 'declined'
  ),
  groups as (
    select x.grp,
           coalesce(p.name, (select g.name from public.guests g where g.id = min(x.guest_id))) as name,
           min(x.first_night) as check_in,
           max(x.last_night) + 1 as check_out,
           jsonb_agg(jsonb_build_object(
             'room', x.room,
             'people', x.headcount,
             'first_night', x.first_night,
             'last_night', x.last_night
           ) order by x.room, x.first_night) as rooms,
           count(*) as room_count,
           coalesce(jsonb_agg(distinct x.notes) filter (where x.notes is not null), '[]'::jsonb) as notes
      from asg x
      left join public.parties p on p.id = x.party_id
     group by x.grp, p.name
  ),
  shaped as (
    select gr.check_in, gr.name,
           jsonb_build_object(
             'name', gr.name,
             'check_in', gr.check_in,
             'check_out', gr.check_out,
             'people', (select coalesce(sum(m.seats), 0) from members m where m.grp = gr.grp),
             'rooms', gr.rooms,
             'notes', gr.notes,
             'members', (select coalesce(jsonb_agg(jsonb_build_object(
                                  'name', m.name,
                                  'people', m.seats,
                                  'meal', nullif(trim(m.plate_preference), ''),
                                  'confirmed', m.confirmed
                                ) order by m.name), '[]'::jsonb)
                           from members m where m.grp = gr.grp)
           ) as party,
           gr.room_count
      from groups gr
     where exists (select 1 from members m where m.grp = gr.grp)
  ),
  list as (
    select coalesce(jsonb_agg(s.party order by s.check_in, s.name), '[]'::jsonb) as parties,
           coalesce(sum((s.party ->> 'people')::int), 0) as people,
           coalesce(sum(s.room_count), 0) as rooms,
           count(*) as party_count
      from shaped s
  )
  select jsonb_build_object(
           'parties', l.parties,
           'totals', jsonb_build_object('parties', l.party_count, 'people', l.people, 'rooms', l.rooms),
           -- Stable for the same list, different the moment anything the hotel
           -- would see changes. Not a secret; just "is this the version they saw".
           'fingerprint', md5(l.parties::text)
         )
    from list l;
$$;

revoke all on function public.hotel_arrivals_list(uuid) from public, anon, authenticated;

-- 2. The hotel's link ---------------------------------------------------------
-- Volatile: it records that the hotel looked, and at which version.
create or replace function public.hotel_arrivals(p_token uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_hotel public.hotels%rowtype;
  v_event public.events%rowtype;
  v_list  jsonb;
begin
  select * into v_hotel from public.hotels where arrivals_token = p_token;
  if not found then
    return null;
  end if;
  select * into v_event from public.events where id = v_hotel.event_id;
  v_list := public.hotel_arrivals_list(v_hotel.id);

  update public.hotels
     set arrivals_seen_at = now(),
         arrivals_seen_fingerprint = v_list ->> 'fingerprint'
   where id = v_hotel.id;

  return jsonb_build_object(
           'hotel', v_hotel.name,
           'wedding', coalesce(nullif(trim(v_event.couple_names), ''), v_event.name),
           'date_line', nullif(trim(v_event.invite_date_line), ''),
           'generated_at', now()
         ) || v_list;
end;
$$;

revoke all on function public.hotel_arrivals(uuid) from public, anon;
grant execute on function public.hotel_arrivals(uuid) to anon, authenticated;

-- 3. The deck's view: the same list, plus whether the hotel has seen it ------
create or replace function public.admin_hotel_arrivals(p_hotel uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_hotel public.hotels%rowtype;
begin
  select * into v_hotel from public.hotels where id = p_hotel;
  if not found or not coalesce(public.can_read_event(v_hotel.event_id), false) then
    raise exception 'not authorised';
  end if;
  return jsonb_build_object(
           'hotel_id', v_hotel.id,
           'hotel', v_hotel.name,
           'token', v_hotel.arrivals_token,
           'seen_at', v_hotel.arrivals_seen_at,
           'seen_fingerprint', v_hotel.arrivals_seen_fingerprint
         ) || public.hotel_arrivals_list(v_hotel.id);
end;
$$;

revoke all on function public.admin_hotel_arrivals(uuid) from public, anon;
grant execute on function public.admin_hotel_arrivals(uuid) to authenticated;

-- 4. A new link, killing the old one -------------------------------------------
create or replace function public.admin_rotate_hotel_arrivals_link(p_hotel uuid)
returns uuid
language plpgsql
volatile
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_event uuid;
  v_token uuid;
begin
  select event_id into v_event from public.hotels where id = p_hotel;
  if v_event is null or not coalesce(public.can_write_event(v_event), false) then
    raise exception 'not authorised';
  end if;
  update public.hotels
     set arrivals_token = gen_random_uuid(),
         arrivals_seen_at = null,
         arrivals_seen_fingerprint = null
   where id = p_hotel
  returning arrivals_token into v_token;
  return v_token;
end;
$$;

revoke all on function public.admin_rotate_hotel_arrivals_link(uuid) from public, anon;
grant execute on function public.admin_rotate_hotel_arrivals_link(uuid) to authenticated;

commit;

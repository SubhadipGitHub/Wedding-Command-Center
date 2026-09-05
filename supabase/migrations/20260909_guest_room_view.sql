-- Where the guest is staying, on their own invitation link
-- ------------------------------------------------------------------
-- Until now a guest could ask for a room but never learn where it is — the
-- thank-you screen promised "we'll be in touch with room details" and that was
-- the end of it. The family assigns rooms in the Command Deck; this exposes
-- exactly that assignment back to the one guest it belongs to.
--
-- The link from a guest to a room is indirect: the Rooms tab assigns a *party*
-- to a numbered slot (`room_assignments.party_id` ← `guests.party_id`), while
-- the older per-guest flow sets `room_assignments.guest_id`. Both are matched
-- here so either kind of assignment shows up.
--
-- A guest can legitimately have more than one row: a party larger than one
-- room spills into a second slot, and the legacy flow can write one row per
-- night. The page renders them all rather than silently showing the first.

begin;

-- Guest-facing read: only the rooms behind this token. Cost, payment status,
-- internal notes and — importantly — the names of whoever else is in the room
-- are all left out; the whole point of the token portal is that a guest can
-- never see another guest.
drop function if exists public.rsvp_room(uuid);
create function public.rsvp_room(p_token uuid)
returns table (
  hotel_name      text,
  hotel_location  text,
  room_label      text,
  slot_number     integer,
  check_in        text,
  check_out       text,
  assignment_date text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select h.name,
         h.location,
         ra.room_label,
         ra.slot_number,
         b.start_date::text,
         b.end_date::text,
         ra.assignment_date::text
  from public.guests g
  join public.room_assignments ra
    on (g.party_id is not null and ra.party_id = g.party_id)
    or ra.guest_id = g.id
  join public.room_bookings b on b.id = ra.room_booking_id
  left join public.hotels h on h.id = b.hotel_id
  where g.rsvp_token = p_token
  order by h.name, ra.slot_number nulls last, ra.assignment_date nulls first;
$$;

revoke all on function public.rsvp_room(uuid) from public;
grant execute on function public.rsvp_room(uuid) to anon, authenticated;

commit;

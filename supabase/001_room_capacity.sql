-- Wedding Command Deck — room capacity & party headcount
-- Run this in the Supabase SQL editor BEFORE using the new room-map assignment
-- flow. The app writes both of these columns, so saving a booking or assigning
-- a party will fail until they exist.

-- 1. Beds per room, per booking. Existing bookings default to 3; edit any
--    booking afterwards to give it a different number.
alter table public.room_bookings
  add column if not exists room_capacity integer not null default 3;

-- 2. How many people of a party this one room holds. A party of 5 against
--    rooms of 3 produces two rows: one with headcount 3, one with 2.
alter table public.room_assignments
  add column if not exists headcount integer;

-- 3. Backfill existing room assignments. Before this change a party occupied
--    exactly one room, so each existing row held that party's whole headcount
--    (the sum of its members' invited_count).
update public.room_assignments ra
set headcount = sub.people
from (
  select ra2.id, sum(coalesce(g.invited_count, 1))::int as people
  from public.room_assignments ra2
  join public.guests g on g.party_id = ra2.party_id
  where ra2.party_id is not null
    and ra2.slot_number is not null
  group by ra2.id
) sub
where ra.id = sub.id
  and ra.headcount is null;

-- 4. A party may now legitimately appear in more than one room. If a unique
--    constraint on party_id alone was ever added it has to go. This lists
--    every unique constraint on the table — keep the one covering
--    (room_booking_id, slot_number), which is still correct, and drop any
--    that is on party_id by itself.
select conname, pg_get_constraintdef(oid) as definition
from pg_constraint
where conrelid = 'public.room_assignments'::regclass
  and contype = 'u';

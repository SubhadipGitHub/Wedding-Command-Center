-- Rooms by night: shared rooms, per-night stays, and rooms held for the couple
-- ------------------------------------------------------------------
-- Until now a numbered room held exactly one party for the whole booking.
-- room_assignments_slot_unique (booking, slot, night-or-whole-stay) made that
-- the database's rule too, so three things the family needed were impossible:
--
--   * a common room — two families, or a few cousins travelling alone, in one
--     room with beds to spare;
--   * a party housed at one hotel for some nights and another hotel for the
--     rest (the deck read them as "fully placed" and wouldn't offer them
--     again; the index would also have refused a second occupant on a night);
--   * a room held for the bride or the groom, who are not guests.
--
-- What changes:
--
--   room_assignments.reserved_for   'bride' | 'groom' — a room held for one of
--                                   the couple. Such a row has no guest and no
--                                   party, and takes one bed (headcount 1); the
--                                   rest of the room can be shared as usual.
--
--   room_assignments_slot_unique    dropped. One room may now carry several
--                                   rows on the same night, one per occupant.
--
--   room_assignments_check_beds()   its replacement. Before a row naming a
--                                   numbered room is written, every night it
--                                   covers is checked: the beds already taken
--                                   in that room that night plus this row's
--                                   must fit the booking's room_capacity. A
--                                   whole-stay row (assignment_date null)
--                                   covers every night of its booking. Also
--                                   refuses a night outside the booking and a
--                                   room number past rooms_booked. The booking
--                                   row is locked first so two editors filling
--                                   the last bed at once can't both succeed.
--
-- Nothing else reads the index: rsvp_room() and hotel_arrivals_list() already
-- return one line per row, and a row held for the couple has no guest or
-- party, so neither sends it to a guest or a hotel.
--
-- Existing rows are untouched — every one is a whole-stay party slot that the
-- old index already kept to one per room.
--
-- Safe to re-run.

begin;

-- 1. A room held for the couple -------------------------------------------------
alter table public.room_assignments add column if not exists reserved_for text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.room_assignments'::regclass
       and conname = 'room_assignments_reserved_for_check'
  ) then
    alter table public.room_assignments
      add constraint room_assignments_reserved_for_check
      check (reserved_for is null or (reserved_for in ('bride', 'groom') and party_id is null and guest_id is null));
  end if;
end $$;

-- 2. Many occupants per room, checked against its beds ---------------------------
drop index if exists public.room_assignments_slot_unique;

-- Lookup for the check below, and for the deck's per-room reads.
create index if not exists room_assignments_booking_slot_idx
  on public.room_assignments (room_booking_id, slot_number);

create or replace function public.room_assignments_check_beds()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  b      public.room_bookings%rowtype;
  night  date;
  taken  integer;
  mine   integer := greatest(coalesce(new.headcount, 1), 1);
  cap    integer;
begin
  -- The older per-guest path names a booking but no room: nothing to fill.
  if new.slot_number is null then
    return new;
  end if;

  select * into b from public.room_bookings where id = new.room_booking_id for update;
  if not found then
    return new; -- the foreign key reports this one
  end if;
  cap := greatest(coalesce(b.room_capacity, 3), 1);

  if new.slot_number > b.rooms_booked then
    raise exception using
      errcode = 'check_violation',
      message = format('Room %s does not exist — this booking has %s room%s.',
                       new.slot_number, b.rooms_booked, case when b.rooms_booked = 1 then '' else 's' end);
  end if;

  if new.assignment_date is not null
     and (new.assignment_date < b.start_date or new.assignment_date > b.end_date) then
    raise exception using
      errcode = 'check_violation',
      message = format('%s is outside this booking (%s to %s).', new.assignment_date, b.start_date, b.end_date);
  end if;

  for night in
    select d::date
      from generate_series(coalesce(new.assignment_date, b.start_date),
                           coalesce(new.assignment_date, b.end_date),
                           interval '1 day') d
  loop
    select coalesce(sum(greatest(coalesce(a.headcount, 1), 1)), 0)
      into taken
      from public.room_assignments a
     where a.room_booking_id = new.room_booking_id
       and a.slot_number = new.slot_number
       and a.id <> new.id
       and (a.assignment_date is null or a.assignment_date = night);

    if taken + mine > cap then
      raise exception using
        errcode = 'check_violation',
        message = format('Room %s has %s of %s bed%s taken on %s — not enough for %s more.',
                         new.slot_number, taken, cap, case when cap = 1 then '' else 's' end, night, mine);
    end if;
  end loop;

  return new;
end;
$$;

revoke all on function public.room_assignments_check_beds() from public, anon, authenticated;

drop trigger if exists room_assignments_check_beds_trg on public.room_assignments;
create trigger room_assignments_check_beds_trg
  before insert or update of room_booking_id, slot_number, assignment_date, headcount
  on public.room_assignments
  for each row execute function public.room_assignments_check_beds();

commit;

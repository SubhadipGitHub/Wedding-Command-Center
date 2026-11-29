-- A booking that differs night by night and room by room
-- ------------------------------------------------------------------
-- Until now a booking was `rooms_booked` identical rooms of `room_capacity`
-- beds, the same every night. Real bookings aren't: a hotel holds 3 rooms
-- on the 9th and 5 from the 10th; room 2 is a twin that sleeps two adults
-- and a cot. This adds:
--
--   room_bookings.max_kids     kids (2 and under) a room takes by default.
--                              Null = no limit. Kids take no bed.
--
--   room_booking_nights        one row per night that has FEWER rooms than
--                              rooms_booked. Rooms 1..rooms_available are the
--                              ones booked that night. A night with no row
--                              has every room. rooms_booked stays "the most
--                              on any night", so room numbers never move.
--
--   room_slot_capacity         one room's own size, for the whole stay
--                              (night null) or one night: max_adults (beds)
--                              and max_kids (null = no limit). A night row
--                              beats a whole-stay row, which beats the
--                              booking's room_capacity / max_kids.
--
--   room_assignments_check_beds()
--                              replaced (same name, same trigger). For every
--                              night a row covers it now refuses a room the
--                              booking doesn't have that night, and adults
--                              over that room's beds that night. Kids are
--                              not refused: the deck shows whether a room
--                              supports them.
--
-- Both new tables carry event_id, copied from the booking by a trigger, and
-- sit behind the usual four event-scoped policies. Neither is read by any
-- guest- or hotel-facing function.
--
-- Two guards keep the data honest:
--   * an override can't be saved that already-placed people don't fit (fewer
--     rooms than the highest room in use that night, fewer beds than are
--     taken). Free those beds first.
--   * when a booking's dates or room count shrink, overrides that now fall
--     outside it are deleted, and rooms_available is lowered to fit.
--
-- Safe to re-run.

begin;

-- 1. Kids per room ---------------------------------------------------------------
alter table public.room_bookings add column if not exists max_kids integer;
do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.room_bookings'::regclass and conname = 'room_bookings_max_kids_check') then
    alter table public.room_bookings add constraint room_bookings_max_kids_check check (max_kids is null or max_kids between 0 and 20);
  end if;
end $$;

-- 2. The two override tables -----------------------------------------------------
create table if not exists public.room_booking_nights (
  id               uuid primary key default gen_random_uuid(),
  event_id         uuid not null references public.events(id) on delete cascade,
  booking_id       uuid not null references public.room_bookings(id) on delete cascade,
  night            date not null,
  rooms_available  integer not null check (rooms_available >= 0),
  created_at       timestamptz not null default now(),
  unique (booking_id, night)
);
create index if not exists room_booking_nights_event_idx on public.room_booking_nights (event_id);

create table if not exists public.room_slot_capacity (
  id           uuid primary key default gen_random_uuid(),
  event_id     uuid not null references public.events(id) on delete cascade,
  booking_id   uuid not null references public.room_bookings(id) on delete cascade,
  slot_number  integer not null check (slot_number >= 1),
  night        date,
  max_adults   integer not null check (max_adults between 1 and 20),
  max_kids     integer check (max_kids is null or max_kids between 0 and 20),
  created_at   timestamptz not null default now()
);
create unique index if not exists room_slot_capacity_one_per_room_night
  on public.room_slot_capacity (booking_id, slot_number, coalesce(night, 'infinity'::date));
create index if not exists room_slot_capacity_event_idx on public.room_slot_capacity (event_id);

alter table public.room_booking_nights enable row level security;
alter table public.room_slot_capacity  enable row level security;
revoke all on table public.room_booking_nights from anon;
revoke all on table public.room_slot_capacity  from anon;
grant select, insert, update, delete on table public.room_booking_nights to authenticated;
grant select, insert, update, delete on table public.room_slot_capacity  to authenticated;

do $$
declare t text;
begin
  foreach t in array array['room_booking_nights', 'room_slot_capacity'] loop
    execute format('drop policy if exists %I on public.%I', t || '_read',   t);
    execute format('drop policy if exists %I on public.%I', t || '_insert', t);
    execute format('drop policy if exists %I on public.%I', t || '_update', t);
    execute format('drop policy if exists %I on public.%I', t || '_delete', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.can_read_event(event_id))', t || '_read', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.can_write_event(event_id))', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.can_write_event(event_id)) with check (public.can_write_event(event_id))', t || '_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.can_write_event(event_id))', t || '_delete', t);
  end loop;
end $$;

-- 3. The rooms a booking has on a night, and what one room takes -----------------
create or replace function public.booking_rooms_on(p_booking uuid, p_night date)
returns integer
language sql
stable
set search_path = public, pg_temp
as $$
  select coalesce(
    (select least(n.rooms_available, b.rooms_booked) from public.room_booking_nights n
      where n.booking_id = p_booking and n.night = p_night),
    b.rooms_booked)
  from public.room_bookings b
  where b.id = p_booking;
$$;

create or replace function public.booking_beds_in(p_booking uuid, p_slot integer, p_night date)
returns integer
language sql
stable
set search_path = public, pg_temp
as $$
  select greatest(coalesce(
    (select c.max_adults from public.room_slot_capacity c
      where c.booking_id = p_booking and c.slot_number = p_slot and c.night = p_night),
    (select c.max_adults from public.room_slot_capacity c
      where c.booking_id = p_booking and c.slot_number = p_slot and c.night is null),
    (select b.room_capacity from public.room_bookings b where b.id = p_booking),
    3), 1);
$$;

revoke all on function public.booking_rooms_on(uuid, date) from public, anon;
revoke all on function public.booking_beds_in(uuid, integer, date) from public, anon;
grant execute on function public.booking_rooms_on(uuid, date) to authenticated;
grant execute on function public.booking_beds_in(uuid, integer, date) to authenticated;

-- 4. Overrides: event from the booking, inside the booking, and nobody stranded --
create or replace function public.room_override_check()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  b      public.room_bookings%rowtype;
  on_night  date;
  taken  integer;
  top    integer;
begin
  select * into b from public.room_bookings where id = new.booking_id;
  if not found then
    return new; -- the foreign key reports this one
  end if;
  new.event_id := b.event_id;

  if tg_table_name = 'room_booking_nights' then
    if new.night < b.start_date or new.night > b.end_date then
      raise exception using errcode = 'check_violation',
        message = format('%s is outside this booking (%s to %s).', new.night, b.start_date, b.end_date);
    end if;
    if new.rooms_available > b.rooms_booked then
      raise exception using errcode = 'check_violation',
        message = format('This booking has %s rooms at most — raise Rooms booked first.', b.rooms_booked);
    end if;
    select coalesce(max(a.slot_number), 0) into top
      from public.room_assignments a
     where a.room_booking_id = new.booking_id
       and a.slot_number is not null
       and (a.assignment_date is null or a.assignment_date = new.night);
    if top > new.rooms_available then
      raise exception using errcode = 'check_violation',
        message = format('Room %s has someone in it on %s, so that night needs at least %s rooms. Free room %s that night first.',
                         top, new.night, top, top);
    end if;
    return new;
  end if;

  -- room_slot_capacity
  if new.slot_number > b.rooms_booked then
    raise exception using errcode = 'check_violation',
      message = format('Room %s does not exist — this booking has %s rooms.', new.slot_number, b.rooms_booked);
  end if;
  if new.night is not null and (new.night < b.start_date or new.night > b.end_date) then
    raise exception using errcode = 'check_violation',
      message = format('%s is outside this booking (%s to %s).', new.night, b.start_date, b.end_date);
  end if;
  -- `on_night`, not `night`: room_slot_capacity has a column of that name.
  for on_night in
    select d::date from generate_series(coalesce(new.night, b.start_date), coalesce(new.night, b.end_date), interval '1 day') d
  loop
    -- A whole-stay size doesn't apply on a night that has its own.
    if new.night is null and exists (
      select 1 from public.room_slot_capacity c
       where c.booking_id = new.booking_id and c.slot_number = new.slot_number and c.night = on_night and c.id <> new.id
    ) then
      continue;
    end if;
    select coalesce(sum(greatest(coalesce(a.headcount, 1), 1)), 0) into taken
      from public.room_assignments a
     where a.room_booking_id = new.booking_id
       and a.slot_number = new.slot_number
       and (a.assignment_date is null or a.assignment_date = on_night);
    if taken > new.max_adults then
      raise exception using errcode = 'check_violation',
        message = format('Room %s already has %s people on %s — it can''t be made smaller than that. Free a bed first.',
                         new.slot_number, taken, on_night);
    end if;
  end loop;
  return new;
end;
$$;

revoke all on function public.room_override_check() from public, anon, authenticated;

drop trigger if exists room_booking_nights_check_trg on public.room_booking_nights;
create trigger room_booking_nights_check_trg
  before insert or update on public.room_booking_nights
  for each row execute function public.room_override_check();

drop trigger if exists room_slot_capacity_check_trg on public.room_slot_capacity;
create trigger room_slot_capacity_check_trg
  before insert or update on public.room_slot_capacity
  for each row execute function public.room_override_check();

-- 5. A booking that shrinks takes its out-of-range overrides with it ------------
create or replace function public.room_bookings_trim_overrides()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  delete from public.room_booking_nights
   where booking_id = new.id and (night < new.start_date or night > new.end_date);
  update public.room_booking_nights
     set rooms_available = new.rooms_booked
   where booking_id = new.id and rooms_available > new.rooms_booked;
  delete from public.room_slot_capacity
   where booking_id = new.id
     and (slot_number > new.rooms_booked
          or (night is not null and (night < new.start_date or night > new.end_date)));
  return new;
end;
$$;

revoke all on function public.room_bookings_trim_overrides() from public, anon, authenticated;

drop trigger if exists room_bookings_trim_overrides_trg on public.room_bookings;
create trigger room_bookings_trim_overrides_trg
  after update of start_date, end_date, rooms_booked on public.room_bookings
  for each row execute function public.room_bookings_trim_overrides();

-- 6. Beds, checked against the room as it is on each night ----------------------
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
  rooms  integer;
begin
  -- The older per-guest path names a booking but no room: nothing to fill.
  if new.slot_number is null then
    return new;
  end if;

  select * into b from public.room_bookings where id = new.room_booking_id for update;
  if not found then
    return new; -- the foreign key reports this one
  end if;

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
    rooms := public.booking_rooms_on(b.id, night);
    if new.slot_number > rooms then
      raise exception using
        errcode = 'check_violation',
        message = format('Room %s isn''t booked on %s — the booking has %s room%s that night.',
                         new.slot_number, night, rooms, case when rooms = 1 then '' else 's' end);
    end if;

    cap := public.booking_beds_in(b.id, new.slot_number, night);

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

-- Adults and kids, and a head count per ceremony
-- ------------------------------------------------------------------
-- Two things the family wants to plan with:
--
--   * Of a party of three, how many are little ones. Kids aged 2 and under
--     take no seat, no plate and no bed, so they are recorded and shown but
--     never counted. invited_count keeps meaning "the people we count"
--     (the deck now labels it Adults), so every existing count stays right.
--
--   * A guest who brings four to the wedding but two to the haldi.
--
--   guests.invited_kids         kids (2 and under) in the invitation.
--   guests.event_counts         { "<ceremony slug>": { "adults": n, "kids": n } }
--                               for a ceremony whose count differs from the
--                               invitation's. A ceremony not in it uses
--                               invited_count / invited_kids. A trigger keeps
--                               it tidy: whole numbers, never negative, and
--                               adults never more than invited_count, so the
--                               invitation stays the ceiling that every bed
--                               count assumes.
--   room_assignments.kids       kids sleeping in that room on top of its
--                               headcount. They take no bed; the room's own
--                               kids limit (20261013) is shown, not enforced.
--
-- Nothing guest-facing changes: rsvp_lookup and rsvp_submit don't read or
-- write these columns, and the existing event-scoped policies cover them.
--
-- Safe to re-run.

begin;

alter table public.guests add column if not exists invited_kids integer not null default 0;
alter table public.guests add column if not exists event_counts jsonb not null default '{}'::jsonb;
alter table public.room_assignments add column if not exists kids integer not null default 0;

do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.guests'::regclass and conname = 'guests_invited_kids_check') then
    alter table public.guests add constraint guests_invited_kids_check check (invited_kids between 0 and 20);
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.guests'::regclass and conname = 'guests_event_counts_object') then
    alter table public.guests add constraint guests_event_counts_object check (jsonb_typeof(event_counts) = 'object');
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.room_assignments'::regclass and conname = 'room_assignments_kids_check') then
    alter table public.room_assignments add constraint room_assignments_kids_check check (kids between 0 and 20);
  end if;
end $$;

-- Every per-ceremony entry made whole: integers, not negative, adults capped
-- at the invitation, kids at 20. Capping rather than refusing means lowering
-- invited_count later (a bulk edit, a reply sync) can't be blocked by an old
-- per-ceremony number; it simply comes down with it.
create or replace function public.guests_tidy_event_counts()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  k     text;
  v     jsonb;
  cap   integer := greatest(coalesce(new.invited_count, 1), 1);
  tidy  jsonb := '{}'::jsonb;
  a     integer;
  c     integer;
begin
  if new.event_counts is null then
    new.event_counts := '{}'::jsonb;
    return new;
  end if;
  for k, v in select * from jsonb_each(new.event_counts) loop
    if jsonb_typeof(v) <> 'object' then
      raise exception using errcode = 'check_violation',
        message = format('The count for %s must be {"adults": n, "kids": n}.', k);
    end if;
    a := least(greatest(coalesce(floor((v ->> 'adults')::numeric)::integer, 0), 0), cap);
    c := least(greatest(coalesce(floor((v ->> 'kids')::numeric)::integer, 0), 0), 20);
    tidy := tidy || jsonb_build_object(k, jsonb_build_object('adults', a, 'kids', c));
  end loop;
  new.event_counts := tidy;
  return new;
end;
$$;

revoke all on function public.guests_tidy_event_counts() from public, anon, authenticated;

drop trigger if exists guests_tidy_event_counts_trg on public.guests;
create trigger guests_tidy_event_counts_trg
  before insert or update of event_counts, invited_count on public.guests
  for each row execute function public.guests_tidy_event_counts();

commit;

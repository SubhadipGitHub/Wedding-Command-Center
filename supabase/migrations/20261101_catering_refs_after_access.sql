-- Catering's reference checks no longer answer people outside the wedding
-- ------------------------------------------------------------------
-- 20261031 added two BEFORE triggers that keep catering rows inside one
-- wedding: catering_meals_check_refs (the ceremony and the caterer) and
-- catering_check_meal (a dish's or a rate's meal). Postgres runs BEFORE row
-- triggers ahead of the RLS WITH CHECK on an insert, so a signed-in user who
-- isn't a member, and who already knew a wedding's id, could insert with a
-- guessed ceremony slug and tell from the error whether it exists there:
-- "That ceremony belongs to a different wedding" meant no, a row-level
-- security error meant yes.
--
-- Both functions now step aside for a signed-in caller who can't write to the
-- wedding: the row goes on to RLS, which refuses it with the same error
-- whatever the slug, vendor or meal. Callers who can write are checked
-- exactly as before. So is a context with no user at all (a maintenance
-- script), which RLS doesn't cover.
--
-- tasks_check_refs (20261017) has the same shape but is left alone on
-- purpose: it also stamps done_at/done_by, and a coordinator ticks tasks off
-- without write access, so the same guard there would stop recording who
-- finished a task.
--
-- Same signatures; create or replace keeps the triggers and the revoked
-- grants. No table or row is changed. Safe to re-run.

begin;

create or replace function public.catering_meals_check_refs()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- Someone who can't write here learns nothing from this trigger: RLS
  -- refuses the row next, the same way whatever it points at.
  if auth.uid() is not null and not public.can_write_event(new.event_id) then
    return new;
  end if;
  if not exists (
    select 1 from public.timeline_events e where e.event_id = new.ceremony and e.owner_event_id = new.event_id
  ) then
    raise exception using errcode = 'check_violation', message = 'That ceremony belongs to a different wedding.';
  end if;
  if new.vendor_id is not null and not exists (
    select 1 from public.vendors v where v.id = new.vendor_id and v.event_id = new.event_id
  ) then
    raise exception using errcode = 'check_violation', message = 'That caterer belongs to a different wedding.';
  end if;
  -- When the counts were given / recorded: stamped when they're first set or
  -- change, unless the caller sets the time itself; cleared with the counts.
  if num_nonnulls(new.guaranteed_veg, new.guaranteed_nonveg, new.guaranteed_jain, new.guaranteed_kids, new.guaranteed_staff) = 0 then
    new.guaranteed_at := null;
  elsif tg_op = 'INSERT' then
    new.guaranteed_at := coalesce(new.guaranteed_at, now());
  elsif (new.guaranteed_veg, new.guaranteed_nonveg, new.guaranteed_jain, new.guaranteed_kids, new.guaranteed_staff)
          is distinct from (old.guaranteed_veg, old.guaranteed_nonveg, old.guaranteed_jain, old.guaranteed_kids, old.guaranteed_staff)
        and new.guaranteed_at is not distinct from old.guaranteed_at then
    new.guaranteed_at := now();
  end if;

  if num_nonnulls(new.actual_veg, new.actual_nonveg, new.actual_jain, new.actual_kids, new.actual_staff) = 0 then
    new.actual_recorded_at := null;
  elsif tg_op = 'INSERT' then
    new.actual_recorded_at := coalesce(new.actual_recorded_at, now());
  elsif (new.actual_veg, new.actual_nonveg, new.actual_jain, new.actual_kids, new.actual_staff)
          is distinct from (old.actual_veg, old.actual_nonveg, old.actual_jain, old.actual_kids, old.actual_staff)
        and new.actual_recorded_at is not distinct from old.actual_recorded_at then
    new.actual_recorded_at := now();
  end if;
  return new;
end;
$$;
revoke all on function public.catering_meals_check_refs() from public, anon, authenticated;

create or replace function public.catering_check_meal()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- As above: no answer for someone who can't write to this wedding.
  if auth.uid() is not null and not public.can_write_event(new.event_id) then
    return new;
  end if;
  if not exists (
    select 1 from public.catering_meals m where m.id = new.meal_id and m.event_id = new.event_id
  ) then
    raise exception using errcode = 'check_violation', message = 'That meal belongs to a different wedding.';
  end if;
  return new;
end;
$$;
revoke all on function public.catering_check_meal() from public, anon, authenticated;

commit;

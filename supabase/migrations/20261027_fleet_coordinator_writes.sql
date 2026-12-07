-- Fleet coordinators run the fleet: cars, drivers, shifts, places and rides
-- ------------------------------------------------------------------
-- 20261025 made 'fleet_coordinator' view-only. They now do the transport
-- job in full, short of deleting and short of money:
--
--   may      add and edit cars, drivers (incl. PIN and link), shifts and
--            places; plan, dispatch, reassign, book a car for, cancel and
--            close rides.
--   may not  delete a car, driver, place or ride (unchanged: deletes stay
--            with the owner, admins and, for cars, the editor who added
--            it); change the guest booking switch or the booking window
--            (event settings, still can_write_event); see or set any cost.
--
-- New: can_write_transport(event) — can_write_event, plus a fleet
-- coordinator. Every other role answers exactly as before.
--
-- Policies moved to it (insert/update; delete too where deleting is part of
-- editing, not removing a thing): fleet_vehicles, drivers,
-- authorized_locations, rides (insert/update); driver_shifts, ride_guests,
-- ride_route_points (insert/update/delete). Delete policies on cars,
-- drivers, places and rides are untouched. driver_locations is the drivers'
-- own GPS feed and stays as it was.
--
-- Functions moved to it: the twelve deck calls behind the Transport tab
-- (list in section 3). Each is rewritten *from its live definition* with its
-- one access check swapped, so the bodies stay exactly as live (20261026's
-- included) and nothing here can drift from them. Re-running finds nothing
-- left to swap. admin_set_transport_booking and admin_set_transport_window
-- deliberately keep can_write_event.
--
-- Money: authenticated may write the six cost columns of fleet_vehicles but
-- not read them (20261015). A fleet coordinator editing a car would blank
-- prices they cannot see, or set ones nobody approved. A BEFORE trigger now
-- keeps those columns as they were (on insert: empty) for any signed-in
-- caller can_see_money refuses. The deck also stops sending them.
--
-- Not destructive: one new function, one trigger, policies that admit one
-- more role.
--
-- Safe to re-run.

begin;

-- ==================================================================
-- 1. Who may change transport
-- ==================================================================
create or replace function public.can_write_transport(p_event uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(public.event_role(p_event) in ('owner', 'admin', 'editor', 'fleet_coordinator'), false);
$$;

revoke all on function public.can_write_transport(uuid) from public, anon;
grant execute on function public.can_write_transport(uuid) to authenticated;

-- ==================================================================
-- 2. Policies
-- ==================================================================
do $$
declare t text;
begin
  foreach t in array array['fleet_vehicles', 'drivers', 'authorized_locations', 'rides'] loop
    execute format('drop policy if exists %I on public.%I', t || '_insert', t);
    execute format('drop policy if exists %I on public.%I', t || '_update', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.can_write_transport(event_id))', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.can_write_transport(event_id)) with check (public.can_write_transport(event_id))', t || '_update', t);
  end loop;

  foreach t in array array['driver_shifts', 'ride_guests', 'ride_route_points'] loop
    execute format('drop policy if exists %I on public.%I', t || '_insert', t);
    execute format('drop policy if exists %I on public.%I', t || '_update', t);
    execute format('drop policy if exists %I on public.%I', t || '_delete', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.can_write_transport(event_id))', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.can_write_transport(event_id)) with check (public.can_write_transport(event_id))', t || '_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.can_write_transport(event_id))', t || '_delete', t);
  end loop;
end $$;

-- ==================================================================
-- 3. The Transport tab's functions
-- ==================================================================
-- Each has exactly one `public.can_write_event(` — its access check (checked
-- live on 2026-12-07). Swap it and recreate from the live text; grants are
-- kept by create or replace. A function missing from the database stops the
-- migration rather than being skipped silently.
do $$
declare
  f   text;
  def text;
begin
  foreach f in array array[
    'public.admin_assign_ride(uuid,uuid)',
    'public.admin_assign_vehicle(uuid,uuid)',
    'public.admin_cancel_ride(uuid,text)',
    'public.admin_clear_driver_shifts(uuid,date,date)',
    'public.admin_complete_ride(uuid)',
    'public.admin_create_driver(uuid,text,text,uuid,text)',
    'public.admin_create_ride(uuid,uuid,uuid,timestamptz,integer,text[],text,integer,uuid,text,text,boolean,uuid)',
    'public.admin_set_driver_pin(uuid,text)',
    'public.admin_set_driver_shifts(uuid,date,date,time,time,text)',
    'public.dispatch_ride_for_event(uuid,uuid)',
    'public.redispatch_due_rides(uuid)',
    'public.seed_transport_locations(uuid)'
  ] loop
    def := pg_get_functiondef(f::regprocedure);
    if position('public.can_write_event(' in def) > 0 then
      execute replace(def, 'public.can_write_event(', 'public.can_write_transport(');
    elsif position('public.can_write_transport(' in def) = 0 then
      raise exception '% checks neither can_write_event nor can_write_transport — look before rewriting it', f;
    end if;
  end loop;
end $$;

-- ==================================================================
-- 4. Costs stay with those who may see them
-- ==================================================================
create or replace function public.fleet_vehicles_keep_money()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- Service role, cron and migrations have no auth.uid(): they may set costs.
  if auth.uid() is null or public.can_see_money(new.event_id) then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.total_cost      := null;
    new.amount_paid     := 0;
    new.rate_amount     := null;
    new.extra_hour_rate := null;
    new.extra_km_rate   := null;
    new.extra_charges   := '[]'::jsonb;
  else
    new.total_cost      := old.total_cost;
    new.amount_paid     := old.amount_paid;
    new.rate_amount     := old.rate_amount;
    new.extra_hour_rate := old.extra_hour_rate;
    new.extra_km_rate   := old.extra_km_rate;
    new.extra_charges   := old.extra_charges;
  end if;
  return new;
end;
$$;

revoke all on function public.fleet_vehicles_keep_money() from public, anon, authenticated;

drop trigger if exists fleet_vehicles_keep_money_trg on public.fleet_vehicles;
create trigger fleet_vehicles_keep_money_trg
  before insert or update on public.fleet_vehicles
  for each row execute function public.fleet_vehicles_keep_money();

commit;

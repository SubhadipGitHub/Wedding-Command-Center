-- Catering (menus, plates given to the caterer and plates served) and the wedding recap
-- ------------------------------------------------------------------
-- The deck only ever knew an *estimate* of plates: confirmed RSVPs × each
-- invitation's meal preference (lib/guests.ts). This adds what happens next:
-- the number given to the caterer, the number actually served, what was on
-- the menu, how the caterer charges, and a saved recap of the whole wedding.
--
--   catering_meals       one meal at one ceremony (a ceremony may have more than
--                        one: "lunch", "dinner"). Holds the caterer, and the
--                        guaranteed and actual plates by line: veg, non-veg,
--                        jain, kids, staff. The estimate is never stored: the
--                        deck works it out from guests every time.
--   catering_menu_items  the dishes on one meal's menu, by course and diet.
--   catering_rates       how that meal is priced: by meal type, one rate a
--                        plate, a package, or not at all. MONEY: read and
--                        written only by roles that see money (can_see_money,
--                        the expenses pattern from 20261014), so a viewer or a
--                        coordinator never receives a rate.
--   event_recaps         a saved copy of the recap's figures and the
--                        organisers' notes, so deleting guests after the
--                        wedding doesn't change it. Owner/admin only to write.
--   event_recap_money    the money half of that copy, behind can_see_money.
--
-- A meal belongs to a ceremony (timeline_events.event_id, a text slug): a
-- renamed slug follows (on update cascade); a deleted ceremony takes its meals,
-- menus and rates with it. The caterer is a vendor of the same wedding.
-- Catering cost here is informational: the deck never adds it to the money
-- totals, which keep using the caterer vendor's own cost.
--
-- No existing table or row is changed. Safe to re-run.

begin;

-- 1. Meals ---------------------------------------------------------------------------
create table if not exists public.catering_meals (
  id                  uuid primary key default gen_random_uuid(),
  event_id            uuid not null references public.events(id) on delete cascade,
  ceremony            text not null references public.timeline_events(event_id) on delete cascade on update cascade,
  meal_label          text not null default '' check (length(meal_label) <= 60),
  vendor_id           uuid references public.vendors(id) on delete set null,
  sort_order          int not null default 0,
  buffer_pct          smallint not null default 0 check (buffer_pct between 0 and 50),
  guaranteed_veg      int check (guaranteed_veg    is null or guaranteed_veg    between 0 and 100000),
  guaranteed_nonveg   int check (guaranteed_nonveg is null or guaranteed_nonveg between 0 and 100000),
  guaranteed_jain     int check (guaranteed_jain   is null or guaranteed_jain   between 0 and 100000),
  guaranteed_kids     int check (guaranteed_kids   is null or guaranteed_kids   between 0 and 100000),
  guaranteed_staff    int check (guaranteed_staff  is null or guaranteed_staff  between 0 and 100000),
  actual_veg          int check (actual_veg        is null or actual_veg        between 0 and 100000),
  actual_nonveg       int check (actual_nonveg     is null or actual_nonveg     between 0 and 100000),
  actual_jain         int check (actual_jain       is null or actual_jain       between 0 and 100000),
  actual_kids         int check (actual_kids       is null or actual_kids       between 0 and 100000),
  actual_staff        int check (actual_staff      is null or actual_staff      between 0 and 100000),
  guaranteed_at       timestamptz,
  actual_recorded_at  timestamptz,
  notes               text check (notes is null or length(notes) <= 2000),
  created_by          uuid references auth.users(id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create unique index if not exists catering_meals_once on public.catering_meals (event_id, ceremony, meal_label);
create index if not exists catering_meals_ceremony_idx on public.catering_meals (ceremony);
create index if not exists catering_meals_vendor_idx on public.catering_meals (vendor_id) where vendor_id is not null;
create index if not exists catering_meals_created_by_idx on public.catering_meals (created_by);

-- 2. Menu items ----------------------------------------------------------------------
create table if not exists public.catering_menu_items (
  id          uuid primary key default gen_random_uuid(),
  event_id    uuid not null references public.events(id) on delete cascade,
  meal_id     uuid not null references public.catering_meals(id) on delete cascade,
  course      text not null default 'other' check (length(btrim(course)) between 1 and 40),
  name        text not null check (length(btrim(name)) between 1 and 120),
  diet        text not null default 'veg' check (diet in ('veg', 'non-veg', 'jain')),
  notes       text check (notes is null or length(notes) <= 500),
  sort_order  int not null default 0,
  created_by  uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists catering_menu_items_meal_idx on public.catering_menu_items (meal_id, sort_order);
create index if not exists catering_menu_items_event_idx on public.catering_menu_items (event_id);
create index if not exists catering_menu_items_created_by_idx on public.catering_menu_items (created_by);

-- 3. Rates (money) -------------------------------------------------------------------
create table if not exists public.catering_rates (
  meal_id           uuid primary key references public.catering_meals(id) on delete cascade,
  event_id          uuid not null references public.events(id) on delete cascade,
  pricing           text not null default 'none' check (pricing in ('per_type', 'per_plate', 'package', 'none')),
  rate_veg          numeric(12, 2) check (rate_veg         is null or rate_veg         >= 0),
  rate_nonveg       numeric(12, 2) check (rate_nonveg      is null or rate_nonveg      >= 0),
  rate_jain         numeric(12, 2) check (rate_jain        is null or rate_jain        >= 0),
  rate_kids         numeric(12, 2) check (rate_kids        is null or rate_kids        >= 0),
  rate_staff        numeric(12, 2) check (rate_staff       is null or rate_staff       >= 0),
  rate_plate        numeric(12, 2) check (rate_plate       is null or rate_plate       >= 0),
  package_amount    numeric(12, 2) check (package_amount   is null or package_amount   >= 0),
  package_plates    int            check (package_plates   is null or package_plates   between 0 and 100000),
  extra_plate_rate  numeric(12, 2) check (extra_plate_rate is null or extra_plate_rate >= 0),
  bill_on           text not null default 'higher' check (bill_on in ('higher', 'actual', 'guaranteed')),
  updated_at        timestamptz not null default now()
);
create index if not exists catering_rates_event_idx on public.catering_rates (event_id);

-- 4. Recap ---------------------------------------------------------------------------
create table if not exists public.event_recaps (
  event_id  uuid primary key references public.events(id) on delete cascade,
  stats     jsonb not null default '{}'::jsonb
              check (jsonb_typeof(stats) = 'object' and octet_length(stats::text) <= 500000),
  notes     text check (notes is null or length(notes) <= 4000),
  saved_at  timestamptz not null default now(),
  saved_by  uuid references auth.users(id) on delete set null
);
create index if not exists event_recaps_saved_by_idx on public.event_recaps (saved_by);

create table if not exists public.event_recap_money (
  event_id  uuid primary key references public.events(id) on delete cascade,
  money     jsonb not null default '{}'::jsonb
              check (jsonb_typeof(money) = 'object' and octet_length(money::text) <= 200000),
  saved_at  timestamptz not null default now()
);

-- 5. References stay inside one wedding, and the timestamps stay honest --------------
create or replace function public.catering_meals_check_refs()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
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
drop trigger if exists catering_meals_check_refs_trg on public.catering_meals;
create trigger catering_meals_check_refs_trg before insert or update on public.catering_meals
  for each row execute function public.catering_meals_check_refs();

-- A dish's or a rate's meal must belong to the same wedding.
create or replace function public.catering_check_meal()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not exists (
    select 1 from public.catering_meals m where m.id = new.meal_id and m.event_id = new.event_id
  ) then
    raise exception using errcode = 'check_violation', message = 'That meal belongs to a different wedding.';
  end if;
  return new;
end;
$$;
revoke all on function public.catering_check_meal() from public, anon, authenticated;
drop trigger if exists catering_menu_items_check_meal_trg on public.catering_menu_items;
create trigger catering_menu_items_check_meal_trg before insert or update of meal_id, event_id on public.catering_menu_items
  for each row execute function public.catering_check_meal();
drop trigger if exists catering_rates_check_meal_trg on public.catering_rates;
create trigger catering_rates_check_meal_trg before insert or update of meal_id, event_id on public.catering_rates
  for each row execute function public.catering_check_meal();

-- Who saved the recap, and when: the database says, not the caller.
create or replace function public.event_recaps_stamp()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.saved_at := now();
  new.saved_by := coalesce(auth.uid(), new.saved_by);
  return new;
end;
$$;
revoke all on function public.event_recaps_stamp() from public, anon, authenticated;
drop trigger if exists event_recaps_stamp_trg on public.event_recaps;
create trigger event_recaps_stamp_trg before insert or update on public.event_recaps
  for each row execute function public.event_recaps_stamp();

create or replace function public.event_recap_money_stamp()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.saved_at := now();
  return new;
end;
$$;
revoke all on function public.event_recap_money_stamp() from public, anon, authenticated;
drop trigger if exists event_recap_money_stamp_trg on public.event_recap_money;
create trigger event_recap_money_stamp_trg before insert or update on public.event_recap_money
  for each row execute function public.event_recap_money_stamp();

-- Creator stamped (20261010) and updated_at kept (20261017).
do $$
declare t text;
begin
  foreach t in array array['catering_meals', 'catering_menu_items'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_stamp_created_by', t);
    execute format(
      'create trigger %I before insert or update on public.%I for each row execute function public.stamp_created_by()',
      t || '_stamp_created_by', t);
  end loop;
  foreach t in array array['catering_meals', 'catering_menu_items', 'catering_rates'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_touch_updated_at', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.touch_updated_at()', t || '_touch_updated_at', t);
  end loop;
end $$;

-- 6. Row Level Security --------------------------------------------------------------
alter table public.catering_meals      enable row level security;
alter table public.catering_menu_items enable row level security;
alter table public.catering_rates      enable row level security;
alter table public.event_recaps        enable row level security;
alter table public.event_recap_money   enable row level security;
revoke all on table public.catering_meals      from anon;
revoke all on table public.catering_menu_items from anon;
revoke all on table public.catering_rates      from anon;
revoke all on table public.event_recaps        from anon;
revoke all on table public.event_recap_money   from anon;
grant select, insert, update, delete on table public.catering_meals      to authenticated;
grant select, insert, update, delete on table public.catering_menu_items to authenticated;
grant select, insert, update, delete on table public.catering_rates      to authenticated;
grant select, insert, update, delete on table public.event_recaps        to authenticated;
grant select, insert, update, delete on table public.event_recap_money   to authenticated;

-- Meals and dishes: every member reads; writers write; the delete rule of 20261010.
do $$
declare t text;
begin
  foreach t in array array['catering_meals', 'catering_menu_items'] loop
    execute format('drop policy if exists %I on public.%I', t || '_read',   t);
    execute format('drop policy if exists %I on public.%I', t || '_insert', t);
    execute format('drop policy if exists %I on public.%I', t || '_update', t);
    execute format('drop policy if exists %I on public.%I', t || '_delete', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.can_read_event(event_id))', t || '_read', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.can_write_event(event_id))', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.can_write_event(event_id)) with check (public.can_write_event(event_id))', t || '_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.can_delete_row(event_id, created_by))', t || '_delete', t);
  end loop;
end $$;

-- Rates: money. Only roles that see money read or write them.
drop policy if exists catering_rates_read   on public.catering_rates;
drop policy if exists catering_rates_insert on public.catering_rates;
drop policy if exists catering_rates_update on public.catering_rates;
drop policy if exists catering_rates_delete on public.catering_rates;
create policy catering_rates_read   on public.catering_rates for select to authenticated
  using (public.can_read_event(event_id) and public.can_see_money(event_id));
create policy catering_rates_insert on public.catering_rates for insert to authenticated
  with check (public.can_write_event(event_id) and public.can_see_money(event_id));
create policy catering_rates_update on public.catering_rates for update to authenticated
  using (public.can_write_event(event_id) and public.can_see_money(event_id))
  with check (public.can_write_event(event_id) and public.can_see_money(event_id));
create policy catering_rates_delete on public.catering_rates for delete to authenticated
  using (public.can_admin_event(event_id));

-- The recap: every member reads; only the owner or an admin saves it.
drop policy if exists event_recaps_read   on public.event_recaps;
drop policy if exists event_recaps_insert on public.event_recaps;
drop policy if exists event_recaps_update on public.event_recaps;
drop policy if exists event_recaps_delete on public.event_recaps;
create policy event_recaps_read   on public.event_recaps for select to authenticated using (public.can_read_event(event_id));
create policy event_recaps_insert on public.event_recaps for insert to authenticated with check (public.can_admin_event(event_id));
create policy event_recaps_update on public.event_recaps for update to authenticated
  using (public.can_admin_event(event_id)) with check (public.can_admin_event(event_id));
create policy event_recaps_delete on public.event_recaps for delete to authenticated using (public.can_admin_event(event_id));

-- Its money half: read only by roles that see money.
drop policy if exists event_recap_money_read   on public.event_recap_money;
drop policy if exists event_recap_money_insert on public.event_recap_money;
drop policy if exists event_recap_money_update on public.event_recap_money;
drop policy if exists event_recap_money_delete on public.event_recap_money;
create policy event_recap_money_read   on public.event_recap_money for select to authenticated
  using (public.can_read_event(event_id) and public.can_see_money(event_id));
create policy event_recap_money_insert on public.event_recap_money for insert to authenticated
  with check (public.can_admin_event(event_id));
create policy event_recap_money_update on public.event_recap_money for update to authenticated
  using (public.can_admin_event(event_id)) with check (public.can_admin_event(event_id));
create policy event_recap_money_delete on public.event_recap_money for delete to authenticated
  using (public.can_admin_event(event_id));

commit;

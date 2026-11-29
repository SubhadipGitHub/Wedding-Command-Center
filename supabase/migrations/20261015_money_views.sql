-- Costs only for the roles that may see them, enforced by the database
-- ------------------------------------------------------------------
-- 20261011 gave the deck a Coordinator, who helps run the day and sees no
-- money. Expenses and attachments already refuse them (they're whole tables),
-- but costs also sit as columns on three tables everyone reads:
--
--   vendors          total_cost, amount_paid
--   room_bookings    total_cost, amount_paid, payment_status
--   fleet_vehicles   total_cost, amount_paid, rate_amount, extra_hour_rate,
--                    extra_km_rate, extra_charges
--
-- RLS decides which rows a caller sees, not which columns, and a column
-- privilege can't depend on the event role. So the money moves behind views:
--
--   * `authenticated` loses SELECT on those columns of the base tables. It
--     keeps SELECT on every other column, and keeps INSERT / UPDATE / DELETE
--     as before. RLS still decides which rows, and editors still write costs
--     to the base table. Reading them back is what changed.
--
--   * vendor_money, room_booking_money, fleet_vehicle_money: id, event_id
--     and the money columns, for the rows of events where can_see_money()
--     holds. Owner, admin, editor and viewer get every row of their events;
--     a coordinator, and anyone else, gets none. The deck loads these
--     alongside the base rows and merges them by id.
--
-- Each view is security_invoker and reads through a SECURITY DEFINER
-- function (the only way past the column revoke). The function does the
-- role check itself, so the view can't be used to reach another wedding.
--
-- Adding a column to one of these three tables later: run
--     select public.grant_non_money_columns();
-- afterwards, or the new column stays unreadable to the deck. Money columns
-- are the fixed list in that function.
--
-- Safe to re-run. Must run after 20261010 and 20261013, whose columns
-- (created_by, max_kids) it grants.

begin;

-- 1. Which columns are money ----------------------------------------------------
create or replace function public.money_columns(p_table text)
returns text[]
language sql
immutable
set search_path = public, pg_temp
as $$
  select case p_table
    when 'vendors'        then array['total_cost', 'amount_paid']
    when 'room_bookings'  then array['total_cost', 'amount_paid', 'payment_status']
    when 'fleet_vehicles' then array['total_cost', 'amount_paid', 'rate_amount', 'extra_hour_rate', 'extra_km_rate', 'extra_charges']
    else array[]::text[]
  end;
$$;

revoke all on function public.money_columns(text) from public, anon, authenticated;

-- 2. Everything else stays readable --------------------------------------------
-- Rebuilt from the catalogue, so it covers every column these tables have
-- when it runs, money aside.
create or replace function public.grant_non_money_columns()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  t    text;
  cols text;
begin
  foreach t in array array['vendors', 'room_bookings', 'fleet_vehicles'] loop
    execute format('revoke select on table public.%I from anon, authenticated', t);
    select string_agg(quote_ident(c.column_name), ', ' order by c.ordinal_position)
      into cols
      from information_schema.columns c
     where c.table_schema = 'public'
       and c.table_name = t
       and not (c.column_name = any (public.money_columns(t)));
    execute format('grant select (%s) on table public.%I to authenticated', cols, t);
  end loop;
end;
$$;

revoke all on function public.grant_non_money_columns() from public, anon, authenticated;

select public.grant_non_money_columns();

-- 3. The money, for those who may see it ----------------------------------------
create or replace function public.vendor_money_rows()
returns table (id uuid, event_id uuid, total_cost numeric, amount_paid numeric)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select v.id, v.event_id, v.total_cost, v.amount_paid
    from public.vendors v
   where public.can_see_money(v.event_id);
$$;

create or replace function public.room_booking_money_rows()
returns table (id uuid, event_id uuid, total_cost numeric, amount_paid numeric, payment_status text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select b.id, b.event_id, b.total_cost, b.amount_paid, b.payment_status
    from public.room_bookings b
   where public.can_see_money(b.event_id);
$$;

create or replace function public.fleet_vehicle_money_rows()
returns table (
  id uuid, event_id uuid, total_cost numeric, amount_paid numeric,
  rate_amount numeric, extra_hour_rate numeric, extra_km_rate numeric, extra_charges jsonb
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select f.id, f.event_id, f.total_cost, f.amount_paid,
         f.rate_amount, f.extra_hour_rate, f.extra_km_rate, f.extra_charges
    from public.fleet_vehicles f
   where public.can_see_money(f.event_id);
$$;

revoke all on function public.vendor_money_rows()        from public, anon;
revoke all on function public.room_booking_money_rows()  from public, anon;
revoke all on function public.fleet_vehicle_money_rows() from public, anon;
grant execute on function public.vendor_money_rows()        to authenticated;
grant execute on function public.room_booking_money_rows()  to authenticated;
grant execute on function public.fleet_vehicle_money_rows() to authenticated;

create or replace view public.vendor_money with (security_invoker = true) as
  select * from public.vendor_money_rows();
create or replace view public.room_booking_money with (security_invoker = true) as
  select * from public.room_booking_money_rows();
create or replace view public.fleet_vehicle_money with (security_invoker = true) as
  select * from public.fleet_vehicle_money_rows();

revoke all on public.vendor_money, public.room_booking_money, public.fleet_vehicle_money from public, anon;
grant select on public.vendor_money, public.room_booking_money, public.fleet_vehicle_money to authenticated;

comment on view public.vendor_money is 'Vendor costs for members who may see money (not coordinators). See 20261015.';
comment on view public.room_booking_money is 'Booking costs and payment status for members who may see money. See 20261015.';
comment on view public.fleet_vehicle_money is 'Car rates and costs for members who may see money. See 20261015.';

commit;

-- PostgREST caches which columns it may expose; tell it they changed.
notify pgrst, 'reload schema';

-- Keep updated_at honest, so offline edits can tell when they collide
-- ------------------------------------------------------------------
-- An edit made without signal is sent later (lib/outbox.ts). Before it lands,
-- the deck compares the row's updated_at with the one the person saw when they
-- made the edit: newer means somebody else changed it meanwhile, and the
-- person is told theirs was saved over it (last write wins).
--
-- That only works if updated_at moves on every change. Several tables had the
-- column but nothing maintaining it, and a few had no column at all.
--
--   touch_updated_at() (20261017) on: events, guests, hotels, parties,
--   room_bookings, vendors, room_assignments, expenses, fleet_vehicles.
--   updated_at added where missing: room_assignments, expenses,
--   fleet_vehicles.
--
-- fleet_vehicles gains a column, so the column grants of 20261015 are
-- rebuilt (grant_non_money_columns), as that migration asks.
--
-- Safe to re-run.

begin;

alter table public.room_assignments add column if not exists updated_at timestamptz not null default now();
alter table public.expenses         add column if not exists updated_at timestamptz not null default now();
alter table public.fleet_vehicles   add column if not exists updated_at timestamptz not null default now();

do $$
declare t text;
begin
  foreach t in array array['events', 'guests', 'hotels', 'parties', 'room_bookings', 'vendors',
                           'room_assignments', 'expenses', 'fleet_vehicles'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_touch_updated_at', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.touch_updated_at()',
                   t || '_touch_updated_at', t);
  end loop;
end $$;

select public.grant_non_money_columns();

commit;

notify pgrst, 'reload schema';

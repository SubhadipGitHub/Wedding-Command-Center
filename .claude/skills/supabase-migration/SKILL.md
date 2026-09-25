---
name: supabase-migration
description: How to write, check and record a Supabase migration in Wedding Command Deck — file naming, idempotency, event-scoped RLS with four policies, SECURITY DEFINER/token-gated functions, grants, and the README ledger. Use whenever adding or changing a table, column, policy, function, trigger or grant.
argument-hint: <short_snake_case_name>
---

# Writing a migration here

The live project is `chyuonjrkiozevgweizd`. It tracks `origin/main`. Migrations are applied by hand, in filename order, and every file must be safe to re-run.

## 0. Preflight

```bash
git fetch -q && git rev-list --count HEAD..origin/main   # must print 0
ls supabase/migrations | tail -3                        # find the next name
```

Then read the live state instead of trusting the README:

- Supabase MCP `list_tables` (schema `public`) and `list_migrations`
- `execute_sql`: `select tablename, policyname, cmd, qual, with_check from pg_policies where schemaname='public' and tablename = '<t>';`

## 1. File name

`supabase/migrations/YYYYMMDD_snake_case_what_it_does.sql`. The date prefix is a **sequence number, not the calendar date**. Take the latest file's prefix and add one day, even if that is in the future. (`20260927_…` was applied on 2026-09-22.)

## 2. Shape of the file

```sql
-- <Title: what this adds, in plain words>
-- ------------------------------------------------------------------
-- Why it exists, what the app does with it, and anything a reader would
-- otherwise "fix" wrongly. List new tables/columns with one line each.
--
-- Safe to re-run.

begin;

-- 1. <section>
alter table public.<t> add column if not exists <col> <type> [not null default …];

create table if not exists public.<t> (
  id          uuid primary key default gen_random_uuid(),
  event_id    uuid not null references public.events(id) on delete cascade,
  …,
  created_at  timestamptz not null default now()
);
create index if not exists <t>_event_idx on public.<t> (event_id, …);

alter table public.<t> enable row level security;
revoke all on table public.<t> from anon;

-- four policies, event-scoped, authenticated only
do $$
declare t text;
begin
  foreach t in array array['<t>'] loop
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

commit;
```

## 3. Rules that are easy to miss

- **`event_id uuid not null`** on every data table, with `on delete cascade` to `events`. The exception is `timeline_events`, which scopes through `owner_event_id`.
- **Constraints that can't use `if not exists`** go inside a `do $$ … if not exists (select 1 from pg_constraint where conrelid = 'public.<t>'::regclass and conname = '<name>') then alter table … add constraint … end if; $$`.
- **URLs the app renders must be https**: `check (col is null or col ~ '^https://')`. Anything else is mixed content or a `javascript:` URL in an `<img>`.
- **Functions**: use `security definer` plus `set search_path = public, pg_temp`. Mark read-only ones `stable`. Recreate a changed signature with `drop function if exists … ; create function …`, because `create or replace` cannot change a return type.
- **Grants on every new function**: `revoke all on function public.f(<args>) from public, anon;`, then grant only what is needed. For deck-only functions that is `to authenticated`. For guest or driver functions it is `to anon, authenticated`, after passing `public-link-audit`.
- **Admin-only actions**, such as membership or event settings, check `public.can_admin_event(<event>)` or `public.is_event_owner(<event>)` inside the function and `raise exception` otherwise.
- **Guest-safe functions** start from `guests.rsvp_token = p_token` (or the driver's token and PIN) and derive `event_id` from that row. Never trust an id the caller passes.
- **Destructive changes** (dropping a column or table, a backfill `update`, or narrowing a type) are called out in the header and need the user's explicit approval before anything is applied.

## 4. Verify before asking to apply

Run this in a scratch database if you have one, or show the statements for the user to run:

```sql
begin;
set local role anon;
select count(*) from public.<t>;             -- expect: permission denied, or 0
select * from public.<new_rsvp_fn>('<a real token>');   -- expect: only the guest-safe columns
rollback;
```

Then `npx tsc --noEmit` if the app's types changed (`lib/types.ts`).

## 5. Apply and record

This step only happens when the user has said to apply it in this conversation.

1. Apply it with Supabase MCP `apply_migration` (name: the file name without the date or `.sql`, in snake_case), or have the user paste it into the SQL editor.
2. Run `get_advisors` for both `security` and `performance`. Fix anything new that this migration caused.
3. Add a row to the README's **Migrations** table with the real date it was applied (IST), plus a short paragraph under it if the change needs explaining.
4. Update the README's **Data model** section, and the feature's own section.

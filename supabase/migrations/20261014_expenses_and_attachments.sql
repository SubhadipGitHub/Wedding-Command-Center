-- Miscellaneous expenses, and files attached to vendors and expenses
-- ------------------------------------------------------------------
-- Money that isn't a vendor (tips, puja samagri, printing, a last-minute
-- taxi) had nowhere to go, and the quotes, invoices and receipts behind
-- every cost lived in someone's WhatsApp. The Vendors tab becomes the one
-- place for both.
--
--   expenses        one line of spending: title, category, amount, how much
--                   is paid, when, who paid, and optionally the vendor it
--                   belongs to. An expense linked to a vendor is an itemised
--                   part of that vendor and is NOT added to the totals again;
--                   only unlinked ones count as "Miscellaneous".
--   attachments     one file, belonging to exactly one vendor or one
--                   expense. The bytes live in Storage; this row is what
--                   lists, names and deletes them.
--   storage bucket  `deck-attachments`, private. Object path:
--                     <event_id>/<vendor|expense>/<parent id>/<uuid>-<name>
--                   15 MB per file; images, PDF, spreadsheets, CSV, Word and
--                   plain text. SVG and HTML are refused: both can carry
--                   script, and the deck previews files in the page.
--
-- Who may see them: these are money documents, so reads need
-- can_see_money() (20261011): a coordinator gets zero rows and can't
-- download a file. Writes need can_write_event(). Deleting follows the rule
-- from 20261010: the owner or an admin deletes anything, an editor only what
-- they added (created_by, stamped by stamp_created_by()).
--
-- Safe to re-run.

begin;

-- 1. Expenses ----------------------------------------------------------------------
create table if not exists public.expenses (
  id           uuid primary key default gen_random_uuid(),
  event_id     uuid not null references public.events(id) on delete cascade,
  title        text not null check (length(btrim(title)) between 1 and 200),
  category     text check (category is null or length(category) <= 60),
  amount       numeric(12, 2) not null default 0 check (amount >= 0),
  amount_paid  numeric(12, 2) not null default 0 check (amount_paid >= 0),
  spent_on     date,
  paid_by      text check (paid_by is null or length(paid_by) <= 120),
  vendor_id    uuid references public.vendors(id) on delete set null,
  notes        text check (notes is null or length(notes) <= 2000),
  created_by   uuid references auth.users(id) on delete set null,
  created_at   timestamptz not null default now()
);
create index if not exists expenses_event_idx on public.expenses (event_id, spent_on);
create index if not exists expenses_vendor_idx on public.expenses (vendor_id) where vendor_id is not null;

-- 2. Attachments ---------------------------------------------------------------------
create table if not exists public.attachments (
  id            uuid primary key default gen_random_uuid(),
  event_id      uuid not null references public.events(id) on delete cascade,
  vendor_id     uuid references public.vendors(id) on delete cascade,
  expense_id    uuid references public.expenses(id) on delete cascade,
  storage_path  text not null unique,
  file_name     text not null check (length(file_name) between 1 and 255),
  mime_type     text,
  size_bytes    bigint check (size_bytes is null or size_bytes >= 0),
  created_by    uuid references auth.users(id) on delete set null,
  created_at    timestamptz not null default now(),
  constraint attachments_one_parent check ((vendor_id is null) <> (expense_id is null)),
  -- The object must sit in this event's folder: the storage policies key
  -- on that folder, so a row pointing elsewhere would be unreadable.
  constraint attachments_path_in_event check (storage_path like event_id::text || '/%')
);
create index if not exists attachments_event_idx on public.attachments (event_id, created_at desc);
create index if not exists attachments_vendor_idx on public.attachments (vendor_id) where vendor_id is not null;
create index if not exists attachments_expense_idx on public.attachments (expense_id) where expense_id is not null;

-- A file's parent must belong to the same wedding.
create or replace function public.attachments_check_parent()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  parent_event uuid;
begin
  if new.vendor_id is not null then
    select v.event_id into parent_event from public.vendors v where v.id = new.vendor_id;
  else
    select e.event_id into parent_event from public.expenses e where e.id = new.expense_id;
  end if;
  if parent_event is distinct from new.event_id then
    raise exception using errcode = 'check_violation', message = 'That file belongs to a different wedding.';
  end if;
  return new;
end;
$$;

revoke all on function public.attachments_check_parent() from public, anon, authenticated;

drop trigger if exists attachments_check_parent_trg on public.attachments;
create trigger attachments_check_parent_trg
  before insert or update of vendor_id, expense_id, event_id on public.attachments
  for each row execute function public.attachments_check_parent();

-- An expense's vendor must belong to the same wedding too.
create or replace function public.expenses_check_vendor()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.vendor_id is not null
     and not exists (select 1 from public.vendors v where v.id = new.vendor_id and v.event_id = new.event_id) then
    raise exception using errcode = 'check_violation', message = 'That vendor belongs to a different wedding.';
  end if;
  return new;
end;
$$;

revoke all on function public.expenses_check_vendor() from public, anon, authenticated;

drop trigger if exists expenses_check_vendor_trg on public.expenses;
create trigger expenses_check_vendor_trg
  before insert or update of vendor_id, event_id on public.expenses
  for each row execute function public.expenses_check_vendor();

-- Creator stamped by the database (function from 20261010).
do $$
declare t text;
begin
  foreach t in array array['expenses', 'attachments'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_stamp_created_by', t);
    execute format(
      'create trigger %I before insert or update on public.%I for each row execute function public.stamp_created_by()',
      t || '_stamp_created_by', t);
  end loop;
end $$;

-- 3. Row Level Security ------------------------------------------------------------
alter table public.expenses    enable row level security;
alter table public.attachments enable row level security;
revoke all on table public.expenses    from anon;
revoke all on table public.attachments from anon;
grant select, insert, update, delete on table public.expenses    to authenticated;
grant select, insert, delete         on table public.attachments to authenticated;

do $$
declare t text;
begin
  foreach t in array array['expenses', 'attachments'] loop
    execute format('drop policy if exists %I on public.%I', t || '_read',   t);
    execute format('drop policy if exists %I on public.%I', t || '_insert', t);
    execute format('drop policy if exists %I on public.%I', t || '_update', t);
    execute format('drop policy if exists %I on public.%I', t || '_delete', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.can_read_event(event_id) and public.can_see_money(event_id))', t || '_read', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.can_write_event(event_id))', t || '_insert', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.can_delete_row(event_id, created_by))', t || '_delete', t);
  end loop;
end $$;

-- An attachment is replaced, never edited, so only expenses get an update policy.
create policy expenses_update on public.expenses for update to authenticated
  using (public.can_write_event(event_id)) with check (public.can_write_event(event_id));

-- 4. Storage -------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'deck-attachments',
  'deck-attachments',
  false,
  15728640,
  array[
    'image/jpeg', 'image/png', 'image/webp', 'image/gif',
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-excel',
    'text/csv',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/msword',
    'text/plain'
  ]
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- The event is the first folder of the path. A name whose first folder
-- isn't a uuid matches nothing, rather than raising on the cast.
create or replace function public.attachment_event_of(p_name text)
returns uuid
language sql
stable
set search_path = public, pg_temp
as $$
  select case
    when (storage.foldername(p_name))[1] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then ((storage.foldername(p_name))[1])::uuid
  end;
$$;

revoke all on function public.attachment_event_of(text) from public, anon;
grant execute on function public.attachment_event_of(text) to authenticated;

drop policy if exists deck_attachments_read   on storage.objects;
drop policy if exists deck_attachments_insert on storage.objects;
drop policy if exists deck_attachments_delete on storage.objects;

create policy deck_attachments_read on storage.objects for select to authenticated
  using (
    bucket_id = 'deck-attachments'
    and public.can_read_event(public.attachment_event_of(name))
    and public.can_see_money(public.attachment_event_of(name))
  );

create policy deck_attachments_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'deck-attachments'
    and public.can_write_event(public.attachment_event_of(name))
  );

-- The deck removes the object only after its attachments row is gone, and
-- that delete is where the owner/admin/creator rule is applied. While a row
-- still points at the object, only someone allowed to delete that row may
-- delete the bytes too, so an editor can't empty another editor's file by
-- calling Storage directly.
create policy deck_attachments_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'deck-attachments'
    and public.can_write_event(public.attachment_event_of(name))
    and not exists (
      select 1 from public.attachments a
       where a.storage_path = storage.objects.name
         and not public.can_delete_row(a.event_id, a.created_by)
    )
  );

commit;

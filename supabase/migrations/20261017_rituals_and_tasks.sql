-- Rituals by tradition, and the work each one needs
-- ------------------------------------------------------------------
-- A wedding is a run of rituals, and which ones depends on the families'
-- traditions: a Bengali wedding has Gaye Holud and Bou Bhaat, a Punjabi one
-- Chooda and Baraat, a Nikah has Walima. Every ritual carries work (book the
-- priest, buy the samagri, fix the mehendi artist) that until now lived in
-- someone's head or a WhatsApp group.
--
-- App-wide, managed by an app administrator (not any one wedding's admin):
--
--   app_admins          who may edit the templates. The first row is added by
--                       hand in the SQL editor; see README.
--   ritual_traditions   'hindu-bengali', 'sikh', … grouped by religion.
--   ritual_templates    the rituals of a tradition, each placed relative to
--                       the wedding day (day_offset -2 = two days before).
--   task_templates      the work for a ritual (or for the whole tradition),
--                       due relative to the ritual's date, with a default
--                       role and an optional checklist (a samagri list).
--
-- Per wedding:
--
--   events.tradition_ids       which traditions this wedding follows. More than
--                              one is fine: interfaith, or two regions.
--   timeline_events.+          ritual_template_id, side (bride/groom/both),
--                              is_private (family-only; not offered to guests
--                              by default), updated_at.
--   tasks                      the to-do list, event-scoped like everything
--                              else. `auto` rows were made by the deck (from a
--                              template, or by a trigger in 20261018) and are
--                              made once: unique per template and ceremony, or
--                              per auto_key.
--
-- Functions:
--
--   apply_traditions(event, traditions, include)  turns templates into this
--       wedding's ceremonies and tasks. Idempotent: a ritual already added is
--       found by ritual_template_id and left alone, a task already made is not
--       made twice. A task whose computed date has already passed is given
--       tomorrow instead, so setting up late doesn't fire a wall of overdue
--       reminders.
--   task_set_status / task_toggle_item  how a coordinator (otherwise
--       read-only) ticks off work given to them or to their role.
--   push_jobs_user / push_jobs_role  push fan-out to one member, or to every
--       member with a role, used by 20261018.
--
-- A ceremony's date moving shifts its own unfinished auto tasks by the same
-- number of days (timeline_events_shift_tasks).
--
-- Nothing here is guest-facing or anon-callable.
--
-- Safe to re-run.

begin;

-- 1. App administrators ----------------------------------------------------------
create table if not exists public.app_admins (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.app_admins enable row level security;
revoke all on table public.app_admins from anon;
grant select on table public.app_admins to authenticated;
drop policy if exists app_admins_read_self on public.app_admins;
create policy app_admins_read_self on public.app_admins for select to authenticated
  using (user_id = (select auth.uid()));

create or replace function public.is_app_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (select 1 from public.app_admins a where a.user_id = auth.uid());
$$;
revoke all on function public.is_app_admin() from public, anon;
grant execute on function public.is_app_admin() to authenticated;

-- 2. Templates -------------------------------------------------------------------
create table if not exists public.ritual_traditions (
  id          text primary key check (id ~ '^[a-z0-9-]{2,40}$'),
  religion    text not null check (religion in ('hindu', 'muslim', 'christian', 'sikh', 'other')),
  region      text,
  name        text not null check (length(btrim(name)) between 1 and 80),
  description text,
  sort_order  integer not null default 0,
  active      boolean not null default true,
  updated_at  timestamptz not null default now()
);

create table if not exists public.ritual_templates (
  id              uuid primary key default gen_random_uuid(),
  tradition_id    text not null references public.ritual_traditions(id) on delete cascade,
  slug            text not null check (slug ~ '^[a-z0-9-]{2,40}$'),
  name            text not null check (length(btrim(name)) between 1 and 80),
  description     text,
  day_offset      integer not null default 0 check (day_offset between -60 and 30),
  default_start   time,
  duration_min    integer check (duration_min is null or duration_min between 0 and 1440),
  side            text not null default 'both' check (side in ('bride', 'groom', 'both')),
  is_private      boolean not null default false,
  dress_code_hint text,
  sort_order      integer not null default 0,
  active          boolean not null default true,
  updated_at      timestamptz not null default now(),
  unique (tradition_id, slug)
);
create index if not exists ritual_templates_tradition_idx on public.ritual_templates (tradition_id, day_offset, sort_order);

create table if not exists public.task_templates (
  id                 uuid primary key default gen_random_uuid(),
  tradition_id       text not null references public.ritual_traditions(id) on delete cascade,
  ritual_template_id uuid references public.ritual_templates(id) on delete cascade,
  title              text not null check (length(btrim(title)) between 1 and 160),
  description        text,
  category           text not null default 'general',
  due_offset_days    integer not null default -7 check (due_offset_days between -365 and 30),
  default_role       text not null default 'editor' check (default_role in ('owner', 'admin', 'editor', 'coordinator')),
  priority           text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  checklist          jsonb not null default '[]'::jsonb check (jsonb_typeof(checklist) = 'array'),
  sort_order         integer not null default 0,
  active             boolean not null default true,
  updated_at         timestamptz not null default now()
);
create index if not exists task_templates_ritual_idx on public.task_templates (ritual_template_id);
create index if not exists task_templates_tradition_idx on public.task_templates (tradition_id);

do $$
declare t text;
begin
  foreach t in array array['ritual_traditions', 'ritual_templates', 'task_templates'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon', t);
    execute format('grant select, insert, update, delete on table public.%I to authenticated', t);
    execute format('drop policy if exists %I on public.%I', t || '_read', t);
    execute format('drop policy if exists %I on public.%I', t || '_insert', t);
    execute format('drop policy if exists %I on public.%I', t || '_update', t);
    execute format('drop policy if exists %I on public.%I', t || '_delete', t);
    execute format('create policy %I on public.%I for select to authenticated using (active or public.is_app_admin())', t || '_read', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.is_app_admin())', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.is_app_admin()) with check (public.is_app_admin())', t || '_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.is_app_admin())', t || '_delete', t);
  end loop;
end $$;

-- 3. The wedding's traditions, and ceremonies that know their ritual -----------------
alter table public.events add column if not exists tradition_ids text[] not null default '{}';

alter table public.timeline_events add column if not exists ritual_template_id uuid references public.ritual_templates(id) on delete set null;
alter table public.timeline_events add column if not exists side text;
alter table public.timeline_events add column if not exists is_private boolean not null default false;
alter table public.timeline_events add column if not exists updated_at timestamptz not null default now();
do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.timeline_events'::regclass and conname = 'timeline_events_side_check') then
    alter table public.timeline_events add constraint timeline_events_side_check check (side is null or side in ('bride', 'groom', 'both'));
  end if;
end $$;
create index if not exists timeline_events_ritual_idx on public.timeline_events (owner_event_id, ritual_template_id) where ritual_template_id is not null;

-- 4. Tasks -------------------------------------------------------------------------
create table if not exists public.tasks (
  id            uuid primary key default gen_random_uuid(),
  event_id      uuid not null references public.events(id) on delete cascade,
  ceremony_id   text references public.timeline_events(event_id) on delete set null on update cascade,
  template_id   uuid references public.task_templates(id) on delete set null,
  auto_key      text,
  title         text not null check (length(btrim(title)) between 1 and 200),
  notes         text check (notes is null or length(notes) <= 4000),
  category      text not null default 'general' check (length(category) <= 40),
  status        text not null default 'todo' check (status in ('todo', 'doing', 'done', 'skipped')),
  priority      text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  due_at        timestamptz,
  assignee_id   uuid references auth.users(id) on delete set null,
  assignee_role text check (assignee_role is null or assignee_role in ('owner', 'admin', 'editor', 'coordinator')),
  checklist     jsonb not null default '[]'::jsonb check (jsonb_typeof(checklist) = 'array'),
  vendor_id     uuid references public.vendors(id) on delete set null,
  auto          boolean not null default false,
  done_at       timestamptz,
  done_by       uuid references auth.users(id) on delete set null,
  created_by    uuid references auth.users(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists tasks_event_due_idx on public.tasks (event_id, status, due_at);
create index if not exists tasks_ceremony_idx on public.tasks (ceremony_id) where ceremony_id is not null;
create index if not exists tasks_assignee_idx on public.tasks (assignee_id) where assignee_id is not null;
create index if not exists tasks_template_idx on public.tasks (template_id) where template_id is not null;
create index if not exists tasks_vendor_idx on public.tasks (vendor_id) where vendor_id is not null;
create index if not exists tasks_created_by_idx on public.tasks (created_by);
create index if not exists tasks_done_by_idx on public.tasks (done_by);
-- Made once: a template's task per ceremony, and a trigger's task per key.
create unique index if not exists tasks_template_once on public.tasks (event_id, template_id, coalesce(ceremony_id, ''))
  where auto and template_id is not null;
create unique index if not exists tasks_auto_key_once on public.tasks (event_id, auto_key) where auto_key is not null;

alter table public.tasks enable row level security;
revoke all on table public.tasks from anon;
grant select, insert, update, delete on table public.tasks to authenticated;
drop policy if exists tasks_read on public.tasks;
drop policy if exists tasks_insert on public.tasks;
drop policy if exists tasks_update on public.tasks;
drop policy if exists tasks_delete on public.tasks;
create policy tasks_read   on public.tasks for select to authenticated using (public.can_read_event(event_id));
create policy tasks_insert on public.tasks for insert to authenticated with check (public.can_write_event(event_id));
create policy tasks_update on public.tasks for update to authenticated using (public.can_write_event(event_id)) with check (public.can_write_event(event_id));
create policy tasks_delete on public.tasks for delete to authenticated using (public.can_delete_row(event_id, created_by));

-- Creator stamped by the database (20261010).
drop trigger if exists tasks_stamp_created_by on public.tasks;
create trigger tasks_stamp_created_by before insert or update on public.tasks
  for each row execute function public.stamp_created_by();

-- updated_at kept honest; offline sync (20261019) compares it.
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.touch_updated_at() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['tasks', 'timeline_events', 'ritual_traditions', 'ritual_templates', 'task_templates'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_touch_updated_at', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.touch_updated_at()', t || '_touch_updated_at', t);
  end loop;
end $$;

-- References inside the same wedding, and who finished it.
create or replace function public.tasks_check_refs()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.ceremony_id is not null and not exists (
    select 1 from public.timeline_events e where e.event_id = new.ceremony_id and e.owner_event_id = new.event_id
  ) then
    raise exception using errcode = 'check_violation', message = 'That ceremony belongs to a different wedding.';
  end if;
  if new.vendor_id is not null and not exists (
    select 1 from public.vendors v where v.id = new.vendor_id and v.event_id = new.event_id
  ) then
    raise exception using errcode = 'check_violation', message = 'That vendor belongs to a different wedding.';
  end if;
  if new.assignee_id is not null and not exists (
    select 1 from public.event_members m where m.user_id = new.assignee_id and m.event_id = new.event_id
  ) then
    raise exception using errcode = 'check_violation', message = 'That person isn''t a member of this wedding.';
  end if;
  if new.status = 'done' and (tg_op = 'INSERT' or old.status is distinct from 'done') then
    new.done_at := now();
    new.done_by := coalesce(auth.uid(), new.done_by);
  elsif new.status <> 'done' then
    new.done_at := null;
    new.done_by := null;
  end if;
  return new;
end;
$$;
revoke all on function public.tasks_check_refs() from public, anon, authenticated;
drop trigger if exists tasks_check_refs_trg on public.tasks;
create trigger tasks_check_refs_trg before insert or update on public.tasks
  for each row execute function public.tasks_check_refs();

-- 5. A coordinator ticks off their own work ------------------------------------------
-- Coordinators stay read-only on rows; these two let them move a task that is
-- theirs (assigned to them, or to the coordinator role with nobody named).
create or replace function public.task_may_tick(t public.tasks)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.can_write_event(t.event_id)
      or (public.event_role(t.event_id) = 'coordinator'
          and (t.assignee_id = auth.uid() or (t.assignee_id is null and t.assignee_role = 'coordinator')));
$$;
revoke all on function public.task_may_tick(public.tasks) from public, anon, authenticated;

create or replace function public.task_set_status(p_task uuid, p_status text)
returns public.tasks
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  t public.tasks;
begin
  select * into t from public.tasks where id = p_task for update;
  if not found or not public.can_read_event(t.event_id) then
    raise exception 'Task not found';
  end if;
  if not public.task_may_tick(t) then
    raise exception 'You can only tick off tasks given to you';
  end if;
  if p_status not in ('todo', 'doing', 'done', 'skipped') then
    raise exception 'Unknown status %', p_status;
  end if;
  update public.tasks set status = p_status where id = p_task returning * into t;
  return t;
end;
$$;
revoke all on function public.task_set_status(uuid, text) from public, anon;
grant execute on function public.task_set_status(uuid, text) to authenticated;

create or replace function public.task_toggle_item(p_task uuid, p_index integer)
returns public.tasks
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  t    public.tasks;
  item jsonb;
begin
  select * into t from public.tasks where id = p_task for update;
  if not found or not public.can_read_event(t.event_id) then
    raise exception 'Task not found';
  end if;
  if not public.task_may_tick(t) then
    raise exception 'You can only tick off tasks given to you';
  end if;
  if p_index < 0 or p_index >= jsonb_array_length(t.checklist) then
    raise exception 'No such checklist item';
  end if;
  item := t.checklist -> p_index;
  item := jsonb_set(item, '{done}', to_jsonb(not coalesce((item ->> 'done')::boolean, false)));
  update public.tasks set checklist = jsonb_set(t.checklist, array[p_index::text], item)
   where id = p_task returning * into t;
  return t;
end;
$$;
revoke all on function public.task_toggle_item(uuid, integer) from public, anon;
grant execute on function public.task_toggle_item(uuid, integer) to authenticated;

-- 6. Templates into a wedding --------------------------------------------------------
-- A checklist template may be plain strings; a task's checklist is objects.
create or replace function public.checklist_from_template(p jsonb)
returns jsonb
language sql
immutable
set search_path = public, pg_temp
as $$
  select coalesce(jsonb_agg(
           case when jsonb_typeof(x) = 'string' then jsonb_build_object('text', x #>> '{}', 'done', false)
                else jsonb_build_object('text', coalesce(x ->> 'text', ''), 'done', false) end
         ), '[]'::jsonb)
    from jsonb_array_elements(coalesce(p, '[]'::jsonb)) x;
$$;
revoke all on function public.checklist_from_template(jsonb) from public, anon, authenticated;

-- 10:00 IST on a date, but never earlier than 10:00 IST tomorrow: a late
-- setup shouldn't start life with a wall of overdue reminders.
create or replace function public.task_due_on(p_day date)
returns timestamptz
language sql
stable
set search_path = public, pg_temp
as $$
  select greatest(
    (p_day::timestamp + time '10:00') at time zone 'Asia/Kolkata',
    ((now() at time zone 'Asia/Kolkata')::date + 1 + time '10:00') at time zone 'Asia/Kolkata'
  );
$$;
revoke all on function public.task_due_on(date) from public, anon, authenticated;

create or replace function public.apply_traditions(
  p_event uuid,
  p_tradition_ids text[],
  p_include uuid[] default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_date        date;
  v_umbrella    text;
  r             record;
  t             record;
  v_ceremony    text;
  v_day         date;
  v_slug        text;
  v_n           integer;
  v_added       integer := 0;
  v_existing    integer := 0;
  v_tasks       integer := 0;
  v_rows        integer;
  v_suffix      text := substr(replace(p_event::text, '-', ''), 1, 6);
begin
  if not public.can_write_event(p_event) then
    raise exception 'Only someone who can edit this wedding can set up its rituals';
  end if;
  select wedding_date into v_date from public.events where id = p_event;
  if v_date is null then
    raise exception 'Set the wedding date first: every ritual is placed relative to it.';
  end if;
  if exists (select 1 from unnest(coalesce(p_tradition_ids, '{}')) x where not exists (select 1 from public.ritual_traditions rt where rt.id = x)) then
    raise exception 'Unknown tradition';
  end if;

  update public.events set tradition_ids = coalesce(p_tradition_ids, '{}') where id = p_event;

  -- A wedding laid out as one umbrella with its ceremonies under it keeps
  -- that shape: new rituals go under the umbrella.
  select count(*), min(e.event_id) into v_n, v_umbrella
    from public.timeline_events e
   where e.owner_event_id = p_event and e.parent_event_id is null
     and exists (select 1 from public.timeline_events c where c.parent_event_id = e.event_id);
  if v_n <> 1 then v_umbrella := null; end if;

  for r in
    select rt.*
      from public.ritual_templates rt
     where rt.active
       and rt.tradition_id = any (coalesce(p_tradition_ids, '{}'))
       and (p_include is null or rt.id = any (p_include))
     order by rt.day_offset, rt.sort_order, rt.name
  loop
    v_day := v_date + r.day_offset;

    select e.event_id into v_ceremony
      from public.timeline_events e
     where e.owner_event_id = p_event and e.ritual_template_id = r.id
     limit 1;

    if v_ceremony is null then
      v_slug := r.slug || '-' || v_suffix;
      v_n := 1;
      while exists (select 1 from public.timeline_events where event_id = v_slug) loop
        v_n := v_n + 1;
        v_slug := r.slug || '-' || v_suffix || '-' || v_n;
      end loop;

      insert into public.timeline_events (
        event_id, owner_event_id, parent_event_id, name, event_date, start_time, end_time,
        dress_code, notes, sort_order, ritual_template_id, side, is_private
      ) values (
        v_slug, p_event, v_umbrella, r.name, v_day, r.default_start,
        case when r.default_start is not null and r.duration_min is not null
             then (r.default_start + make_interval(mins => r.duration_min))::time end,
        r.dress_code_hint, r.description, r.sort_order + (r.day_offset + 100) * 100,
        r.id, r.side, r.is_private
      );
      v_ceremony := v_slug;
      v_added := v_added + 1;
    else
      v_existing := v_existing + 1;
    end if;

    for t in
      select tt.* from public.task_templates tt
       where tt.active and tt.ritual_template_id = r.id
       order by tt.sort_order, tt.title
    loop
      insert into public.tasks (event_id, ceremony_id, template_id, title, notes, category, priority,
                                due_at, assignee_role, checklist, auto)
      select p_event, v_ceremony, t.id, t.title, t.description, t.category, t.priority,
             public.task_due_on(v_day + t.due_offset_days), t.default_role,
             public.checklist_from_template(t.checklist), true
       where not exists (
         select 1 from public.tasks x
          where x.event_id = p_event and x.template_id = t.id and coalesce(x.ceremony_id, '') = v_ceremony and x.auto
       );
      get diagnostics v_rows = row_count;
      v_tasks := v_tasks + v_rows;
    end loop;
  end loop;

  -- Work for the tradition as a whole (book the priest, the invitation cards).
  for t in
    select tt.* from public.task_templates tt
     where tt.active and tt.ritual_template_id is null
       and tt.tradition_id = any (coalesce(p_tradition_ids, '{}'))
     order by tt.sort_order, tt.title
  loop
    insert into public.tasks (event_id, template_id, title, notes, category, priority,
                              due_at, assignee_role, checklist, auto)
    select p_event, t.id, t.title, t.description, t.category, t.priority,
           public.task_due_on(v_date + t.due_offset_days), t.default_role,
           public.checklist_from_template(t.checklist), true
     where not exists (
       select 1 from public.tasks x
        where x.event_id = p_event and x.template_id = t.id and x.ceremony_id is null and x.auto
     );
    get diagnostics v_rows = row_count;
    v_tasks := v_tasks + v_rows;
  end loop;

  return jsonb_build_object('rituals_added', v_added, 'rituals_existing', v_existing, 'tasks_added', v_tasks);
end;
$$;
revoke all on function public.apply_traditions(uuid, text[], uuid[]) from public, anon;
grant execute on function public.apply_traditions(uuid, text[], uuid[]) to authenticated;

-- 7. A ceremony that moves takes its unfinished auto tasks with it ---------------------
create or replace function public.timeline_events_shift_tasks()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if old.event_date is not null and new.event_date is not null and new.event_date <> old.event_date then
    update public.tasks
       set due_at = due_at + make_interval(days => new.event_date - old.event_date)
     where ceremony_id = new.event_id
       and auto
       and due_at is not null
       and status in ('todo', 'doing');
  end if;
  return new;
end;
$$;
revoke all on function public.timeline_events_shift_tasks() from public, anon, authenticated;
drop trigger if exists timeline_events_shift_tasks_trg on public.timeline_events;
create trigger timeline_events_shift_tasks_trg after update of event_date on public.timeline_events
  for each row execute function public.timeline_events_shift_tasks();

-- 8. Push to one member, or to a role ---------------------------------------------
create or replace function public.push_jobs_user(
  p_event uuid, p_user uuid, p_title text, p_body text, p_tag text, p_url text default '/'
) returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'endpoint', s.endpoint,
           'keys',     jsonb_build_object('p256dh', s.p256dh, 'auth', s.auth),
           'title',    p_title,
           'body',     p_body,
           'url',      coalesce(p_url, '/'),
           'tag',      p_tag
         )), '[]'::jsonb)
    from public.push_subscriptions s
   where s.audience = 'FAMILY' and s.event_id = p_event and s.user_id = p_user;
$$;
revoke all on function public.push_jobs_user(uuid, uuid, text, text, text, text) from public, anon, authenticated;

create or replace function public.push_jobs_role(
  p_event uuid, p_roles text[], p_title text, p_body text, p_tag text, p_url text default '/'
) returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'endpoint', s.endpoint,
           'keys',     jsonb_build_object('p256dh', s.p256dh, 'auth', s.auth),
           'title',    p_title,
           'body',     p_body,
           'url',      coalesce(p_url, '/'),
           'tag',      p_tag
         )), '[]'::jsonb)
    from public.push_subscriptions s
    join public.event_members m on m.user_id = s.user_id and m.event_id = s.event_id
   where s.audience = 'FAMILY' and s.event_id = p_event and m.role = any (p_roles);
$$;
revoke all on function public.push_jobs_role(uuid, text[], text, text, text, text) from public, anon, authenticated;

commit;

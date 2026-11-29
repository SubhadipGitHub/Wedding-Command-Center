-- The deck keeps the plan moving on its own
-- ------------------------------------------------------------------
-- During wedding week nobody has time to check a task list. This migration
-- makes the list come to them, and keeps it honest without anybody tidying
-- it. Pushes go to the family's own team only, never to a guest or a vendor:
-- the deck still sends nothing on the family's behalf.
--
-- Scheduled (pg_cron, same pattern as 20261001):
--
--   wcd-task-reminders  every 15 min.
--                       Due within 2 hours: one push per person, listing
--                         their tasks (reminded_at stamps them).
--                       Overdue: one push per person (escalated_at).
--                       Overdue a day, or urgent and overdue: one push to
--                         the owner and admins (owner_escalated_at).
--   wcd-ritual-start    every 15 min. A ritual starting within the hour:
--                         "Haldi at 10:00 · 3 tasks still open", to every
--                         member (start_reminded_at stamps it).
--   wcd-daily-digest    07:30 IST. Each member with notifications on gets
--                         their day: today's rituals, their open tasks,
--                         overdue, arrivals. No money in it.
--
-- Tasks that open and close themselves (auto_key, made once per wedding):
--
--   room-for:<party|guest>     a guest confirms and asks for a room but has
--                              none → "Find a room for …" (editors, 48 h).
--                              Closed by itself when a room is assigned.
--   vendor-advance:<vendor>    a vendor gets a cost with nothing paid →
--                              "Pay the advance to …" (owner, 3 days).
--                              Closed by itself once anything is paid.
--
-- Any member (coordinators and viewers too) may now turn notifications on;
-- before, admin_save_push_subscription() required edit rights.
--
-- Each push is stamped before it is sent, so a failed post never repeats
-- every 15 minutes, and its tag matches the in-app bell so the two collapse.
--
-- Safe to re-run.

begin;

alter table public.tasks add column if not exists reminded_at        timestamptz;
alter table public.tasks add column if not exists escalated_at       timestamptz;
alter table public.tasks add column if not exists owner_escalated_at timestamptz;
alter table public.timeline_events add column if not exists start_reminded_at timestamptz;

-- A changed due date earns a fresh reminder.
create or replace function public.tasks_reset_reminders()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.due_at is distinct from old.due_at then
    new.reminded_at := null;
    new.escalated_at := null;
    new.owner_escalated_at := null;
  end if;
  return new;
end;
$$;
revoke all on function public.tasks_reset_reminders() from public, anon, authenticated;
drop trigger if exists tasks_reset_reminders_trg on public.tasks;
create trigger tasks_reset_reminders_trg before update of due_at on public.tasks
  for each row execute function public.tasks_reset_reminders();

-- Who a task is for: its assignee, or everyone holding its role.
create or replace function public.task_recipients(p_event uuid, p_assignee uuid, p_role text)
returns setof uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p_assignee where p_assignee is not null
  union
  select m.user_id from public.event_members m
   where p_assignee is null and m.event_id = p_event
     and m.role = coalesce(p_role, 'editor');
$$;
revoke all on function public.task_recipients(uuid, uuid, text) from public, anon, authenticated;

-- 1. Reminders and escalation ---------------------------------------------------
create or replace function public.task_reminders()
returns integer
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  r       record;
  v_ids   uuid[];
  v_sent  integer := 0;
  v_list  text;
begin
  -- Due within two hours, not yet reminded.
  select array_agg(id) into v_ids from public.tasks
   where status in ('todo', 'doing') and reminded_at is null
     and due_at is not null and due_at > now() and due_at <= now() + interval '2 hours';
  if v_ids is not null then
    update public.tasks set reminded_at = now() where id = any (v_ids);
    for r in
      select t.event_id, u.user_id, count(*) n,
             string_agg(t.title, ' · ' order by t.due_at) titles,
             min(t.due_at) first_due
        from public.tasks t
        cross join lateral public.task_recipients(t.event_id, t.assignee_id, t.assignee_role) u(user_id)
       where t.id = any (v_ids)
       group by t.event_id, u.user_id
    loop
      begin
        v_list := left(r.titles, 180);
        perform public.push_dispatch(public.push_jobs_user(
          r.event_id, r.user_id,
          case when r.n = 1 then 'Due soon' else r.n || ' tasks due soon' end,
          v_list || ' · by ' || to_char(r.first_due at time zone 'Asia/Kolkata', 'HH24:MI'),
          'tasks:due:' || r.user_id || ':' || to_char(now(), 'YYYYMMDDHH24MI'),
          '/?tab=tasks'));
        v_sent := v_sent + 1;
      exception when others then
        raise notice 'task_reminders: due-soon push skipped: %', sqlerrm;
      end;
    end loop;
  end if;

  -- Overdue, not yet escalated to whoever holds it.
  v_ids := null;
  select array_agg(id) into v_ids from public.tasks
   where status in ('todo', 'doing') and escalated_at is null
     and due_at is not null and due_at <= now();
  if v_ids is not null then
    update public.tasks set escalated_at = now() where id = any (v_ids);
    for r in
      select t.event_id, u.user_id, count(*) n, string_agg(t.title, ' · ' order by t.due_at) titles
        from public.tasks t
        cross join lateral public.task_recipients(t.event_id, t.assignee_id, t.assignee_role) u(user_id)
       where t.id = any (v_ids)
       group by t.event_id, u.user_id
    loop
      begin
        perform public.push_dispatch(public.push_jobs_user(
          r.event_id, r.user_id,
          case when r.n = 1 then 'Overdue' else r.n || ' tasks overdue' end,
          left(r.titles, 200),
          'tasks:overdue:' || r.user_id || ':' || to_char(now(), 'YYYYMMDDHH24MI'),
          '/?tab=tasks'));
        v_sent := v_sent + 1;
      exception when others then
        raise notice 'task_reminders: overdue push skipped: %', sqlerrm;
      end;
    end loop;
  end if;

  -- A day overdue, or urgent and overdue: the owner and admins hear about it.
  v_ids := null;
  select array_agg(id) into v_ids from public.tasks
   where status in ('todo', 'doing') and owner_escalated_at is null and due_at is not null
     and (due_at <= now() - interval '24 hours' or (priority = 'urgent' and due_at <= now()));
  if v_ids is not null then
    update public.tasks set owner_escalated_at = now() where id = any (v_ids);
    for r in
      select t.event_id, count(*) n, string_agg(t.title, ' · ' order by t.due_at) titles
        from public.tasks t where t.id = any (v_ids) group by t.event_id
    loop
      begin
        perform public.push_dispatch(public.push_jobs_role(
          r.event_id, array['owner', 'admin'],
          case when r.n = 1 then 'A task is stuck' else r.n || ' tasks are stuck' end,
          left(r.titles, 200) || ' · Tasks → Overdue',
          'tasks:stuck:' || r.event_id || ':' || to_char(now(), 'YYYYMMDDHH24MI'),
          '/?tab=tasks'));
        v_sent := v_sent + 1;
      exception when others then
        raise notice 'task_reminders: owner escalation skipped: %', sqlerrm;
      end;
    end loop;
  end if;

  return v_sent;
end;
$$;
revoke all on function public.task_reminders() from public, anon, authenticated;

-- 2. A ritual about to start ------------------------------------------------------
create or replace function public.ritual_start_reminders()
returns integer
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  r      record;
  v_open integer;
  v_sent integer := 0;
  v_now  timestamp := now() at time zone 'Asia/Kolkata';
begin
  for r in
    select e.event_id, e.owner_event_id, e.name, e.start_time, e.venue_name
      from public.timeline_events e
     where e.start_reminded_at is null
       and e.event_date is not null and e.start_time is not null
       and (e.event_date + e.start_time) > v_now
       and (e.event_date + e.start_time) <= v_now + interval '60 minutes'
  loop
    begin
      update public.timeline_events set start_reminded_at = now() where event_id = r.event_id;
      select count(*) into v_open from public.tasks
       where ceremony_id = r.event_id and status in ('todo', 'doing');
      perform public.push_dispatch(public.push_jobs_role(
        r.owner_event_id, array['owner', 'admin', 'editor', 'coordinator', 'viewer'],
        r.name || ' at ' || to_char(r.start_time, 'HH24:MI'),
        coalesce(r.venue_name || ' · ', '')
          || case when v_open = 0 then 'everything for it is done' else v_open || ' task' || case when v_open = 1 then '' else 's' end || ' still open' end,
        'ritual:' || r.event_id || ':start',
        '/?tab=tasks'));
      v_sent := v_sent + 1;
    exception when others then
      raise notice 'ritual_start_reminders: % skipped: %', r.event_id, sqlerrm;
    end;
  end loop;
  return v_sent;
end;
$$;
revoke all on function public.ritual_start_reminders() from public, anon, authenticated;

-- 3. The morning digest -------------------------------------------------------------
create or replace function public.daily_digest()
returns integer
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  r          record;
  v_today    date := (now() at time zone 'Asia/Kolkata')::date;
  v_rituals  text;
  v_mine     integer;
  v_overdue  integer;
  v_arriving integer;
  v_body     text;
  v_sent     integer := 0;
begin
  for r in
    select distinct s.event_id, s.user_id, m.role
      from public.push_subscriptions s
      join public.event_members m on m.event_id = s.event_id and m.user_id = s.user_id
      join public.events ev on ev.id = s.event_id
     where s.audience = 'FAMILY'
       -- Only weddings still being planned or happening now.
       and (ev.wedding_date is null or ev.wedding_date >= v_today - 3)
  loop
    begin
      select string_agg(e.name || coalesce(' ' || to_char(e.start_time, 'HH24:MI'), ''), ', ' order by e.start_time nulls last)
        into v_rituals
        from public.timeline_events e
       where e.owner_event_id = r.event_id and e.event_date = v_today;

      select count(*) filter (where t.due_at < now()),
             count(*) filter (where t.due_at < ((v_today + 1)::timestamp at time zone 'Asia/Kolkata'))
        into v_overdue, v_mine
        from public.tasks t
       where t.event_id = r.event_id and t.status in ('todo', 'doing')
         and r.user_id in (select public.task_recipients(t.event_id, t.assignee_id, t.assignee_role));

      select count(*) into v_arriving from public.guests g
       where g.event_id = r.event_id and g.rsvp_status = 'confirmed' and g.arrival_date = v_today;

      if v_rituals is null and coalesce(v_mine, 0) = 0 and coalesce(v_arriving, 0) = 0 then
        continue; -- nothing to say is better than an empty digest
      end if;

      v_body := concat_ws(' · ',
        case when v_rituals is not null then 'Today: ' || v_rituals end,
        case when v_mine > 0 then v_mine || ' task' || case when v_mine = 1 then '' else 's' end
             || case when v_overdue > 0 then ' (' || v_overdue || ' overdue)' else '' end end,
        case when v_arriving > 0 then v_arriving || ' guest' || case when v_arriving = 1 then '' else 's' end || ' arriving' end);

      perform public.push_dispatch(public.push_jobs_user(
        r.event_id, r.user_id, 'Your day', left(v_body, 240),
        'digest:' || r.event_id || ':' || v_today, '/?tab=tasks'));
      v_sent := v_sent + 1;
    exception when others then
      raise notice 'daily_digest: skipped one: %', sqlerrm;
    end;
  end loop;
  return v_sent;
end;
$$;
revoke all on function public.daily_digest() from public, anon, authenticated;

-- 4. Tasks that open and close themselves -----------------------------------------
create or replace function public.guests_room_task()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_key   text;
  v_who   text;
  v_party text;
begin
  if new.rsvp_status = 'confirmed' and new.accommodation_needed is true
     and (tg_op = 'INSERT' or old.rsvp_status is distinct from 'confirmed' or old.accommodation_needed is distinct from true) then
    -- Already has a room, on their own or through their party: nothing to do.
    if exists (select 1 from public.room_assignments a
                where a.guest_id = new.id or (new.party_id is not null and a.party_id = new.party_id)) then
      return new;
    end if;
    select p.name into v_party from public.parties p where p.id = new.party_id;
    v_key := 'room-for:' || coalesce(new.party_id::text, new.id::text);
    v_who := coalesce(v_party, new.name);
    insert into public.tasks (event_id, auto_key, title, notes, category, priority, due_at, assignee_role, auto)
    values (new.event_id, v_key, 'Find a room for ' || v_who,
            v_who || ' confirmed and asked for a room. Rooms → put them in one.',
            'rooms', 'high', now() + interval '48 hours', 'editor', true)
    on conflict (event_id, auto_key) where auto_key is not null do nothing;
  end if;
  return new;
end;
$$;
revoke all on function public.guests_room_task() from public, anon, authenticated;
drop trigger if exists guests_room_task_trg on public.guests;
create trigger guests_room_task_trg after insert or update of rsvp_status, accommodation_needed on public.guests
  for each row execute function public.guests_room_task();

create or replace function public.room_assignments_close_task()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.tasks
     set status = 'done'
   where event_id = new.event_id
     and status in ('todo', 'doing')
     and auto_key in ('room-for:' || coalesce(new.party_id::text, '-'), 'room-for:' || coalesce(new.guest_id::text, '-'));
  return new;
end;
$$;
revoke all on function public.room_assignments_close_task() from public, anon, authenticated;
drop trigger if exists room_assignments_close_task_trg on public.room_assignments;
create trigger room_assignments_close_task_trg after insert on public.room_assignments
  for each row execute function public.room_assignments_close_task();

create or replace function public.vendors_advance_task()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if coalesce(new.total_cost, 0) > 0 and coalesce(new.amount_paid, 0) = 0 then
    insert into public.tasks (event_id, auto_key, vendor_id, title, notes, category, priority, due_at, assignee_role, auto)
    values (new.event_id, 'vendor-advance:' || new.id, new.id, 'Pay the advance to ' || new.name,
            'Nothing is paid yet. Record the payment on the vendor and this closes itself.',
            'payment', 'normal', now() + interval '3 days', 'owner', true)
    on conflict (event_id, auto_key) where auto_key is not null do nothing;
  elsif coalesce(new.amount_paid, 0) > 0 then
    update public.tasks set status = 'done'
     where event_id = new.event_id and auto_key = 'vendor-advance:' || new.id and status in ('todo', 'doing');
  end if;
  return new;
end;
$$;
revoke all on function public.vendors_advance_task() from public, anon, authenticated;
drop trigger if exists vendors_advance_task_trg on public.vendors;
create trigger vendors_advance_task_trg after insert or update of total_cost, amount_paid on public.vendors
  for each row execute function public.vendors_advance_task();

-- 5. Every member can turn notifications on ----------------------------------------
-- Until now only editors and up could subscribe, so a coordinator (whose whole
-- job is reacting on the day) could never get a reminder. Any member may now.
create or replace function public.admin_save_push_subscription(
  p_event    uuid,
  p_endpoint text,
  p_p256dh   text,
  p_auth     text
) returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- coalesce: can_read_event() is NULL-safe already, but this guard must
  -- never fall through for a stranger.
  if not coalesce(public.can_read_event(p_event), false) then
    return false;
  end if;
  if auth.uid() is null then
    return false;
  end if;
  if coalesce(p_endpoint, '') = '' or coalesce(p_p256dh, '') = '' or coalesce(p_auth, '') = '' then
    return false;
  end if;

  insert into public.push_subscriptions (endpoint, audience, p256dh, auth, user_id, event_id)
  values (p_endpoint, 'FAMILY', p_p256dh, p_auth, auth.uid(), p_event)
  on conflict (endpoint, audience) do update
    set p256dh       = excluded.p256dh,
        auth         = excluded.auth,
        user_id      = excluded.user_id,
        driver_id    = null,
        guest_id     = null,
        event_id     = excluded.event_id,
        last_seen_at = now();

  perform public.push_prune_stale();
  return true;
end;
$$;
revoke all on function public.admin_save_push_subscription(uuid, text, text, text) from public, anon;
grant execute on function public.admin_save_push_subscription(uuid, text, text, text) to authenticated;

-- 6. Schedules ----------------------------------------------------------------------
do $$
begin
  perform cron.schedule('wcd-task-reminders', '*/15 * * * *', 'select public.task_reminders();');
  perform cron.schedule('wcd-ritual-start', '*/15 * * * *', 'select public.ritual_start_reminders();');
  -- 02:00 UTC is 07:30 IST.
  perform cron.schedule('wcd-daily-digest', '0 2 * * *', 'select public.daily_digest();');
exception when others then
  raise notice 'pg_cron not available; reminders and the digest will not run on their own: %', sqlerrm;
end $$;

commit;

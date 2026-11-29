-- A Coordinator: sees the plan to help run it, never the money
-- ------------------------------------------------------------------
-- A fifth role for the family member or friend who helps on the day: they
-- see guests, rooms, ceremonies and transport, change nothing, and see no
-- costs, payments, expenses or the bills and quotes attached to them.
--
--   'coordinator'           allowed in event_members.role and
--                           event_invitations.role, and by invite_to_event.
--   can_see_money(event)    every member except a coordinator. The expenses
--                           and attachments tables (20261014) gate their
--                           reads on it, so a coordinator gets zero rows from
--                           the database itself.
--
-- What needs no change: can_read_event() is "any member", so a coordinator
-- reads what a viewer reads; can_write_event() lists owner/admin/editor, so
-- a coordinator can write nothing, exactly like a viewer.
--
-- The cost columns that live on vendors, room_bookings and fleet_vehicles
-- are hidden by the deck, not by RLS — Postgres can't hide a column per
-- event role. Anything that is purely money is in its own table for that
-- reason.
--
-- Safe to re-run.

begin;

-- 1. The vocabulary --------------------------------------------------------------
alter table public.event_members     drop constraint if exists event_members_role_check;
alter table public.event_members     add  constraint event_members_role_check
  check (role in ('owner', 'admin', 'editor', 'coordinator', 'viewer'));

alter table public.event_invitations drop constraint if exists event_invitations_role_check;
alter table public.event_invitations add  constraint event_invitations_role_check
  check (role in ('admin', 'editor', 'coordinator', 'viewer'));

-- 2. Who may see money -----------------------------------------------------------
create or replace function public.can_see_money(p_event uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(public.event_role(p_event) in ('owner', 'admin', 'editor', 'viewer'), false);
$$;

revoke all on function public.can_see_money(uuid) from public, anon;
grant execute on function public.can_see_money(uuid) to authenticated;

-- 3. Sharing accepts the new role ------------------------------------------------
create or replace function public.invite_to_event(
  p_event uuid,
  p_email text,
  p_role  text default 'viewer'
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_user  uuid;
begin
  if not public.can_admin_event(p_event) then
    raise exception 'Only an admin or the owner can share this event';
  end if;
  if p_role not in ('admin', 'editor', 'coordinator', 'viewer') then
    raise exception 'Role must be admin, editor, coordinator or viewer';
  end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'That does not look like an email address';
  end if;

  select u.id into v_user from auth.users u where lower(u.email) = v_email order by u.created_at limit 1;

  if v_user is not null then
    if exists (select 1 from public.event_members m where m.event_id = p_event and m.user_id = v_user) then
      update public.event_members
         set role = p_role
       where event_id = p_event
         and user_id = v_user
         and role <> 'owner';
      return jsonb_build_object('status', 'updated', 'email', v_email);
    end if;

    insert into public.event_members (event_id, user_id, role, invited_by)
    values (p_event, v_user, p_role, auth.uid());
    return jsonb_build_object('status', 'added', 'email', v_email);
  end if;

  insert into public.event_invitations (event_id, email, role, invited_by)
  values (p_event, v_email, p_role, auth.uid())
  on conflict (event_id, lower(email)) where accepted_at is null
  do update set role = excluded.role, invited_by = excluded.invited_by, created_at = now();

  return jsonb_build_object('status', 'invited', 'email', v_email);
end;
$$;

revoke all on function public.invite_to_event(uuid, text, text) from public, anon;
grant execute on function public.invite_to_event(uuid, text, text) to authenticated;

-- 4. Sharing lists them between editors and viewers ------------------------------
create or replace function public.event_members_list(p_event uuid)
returns table (
  user_id      uuid,
  email        text,
  display_name text,
  role         text,
  created_at   timestamptz,
  is_you       boolean
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select m.user_id,
         u.email::text,
         coalesce(nullif(btrim(u.raw_user_meta_data ->> 'display_name'), ''),
                  nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''),
                  nullif(btrim(u.raw_user_meta_data ->> 'name'), '')),
         m.role,
         m.created_at,
         m.user_id = auth.uid()
  from public.event_members m
  join auth.users u on u.id = m.user_id
  where m.event_id = p_event
    and public.can_read_event(p_event)
  order by case m.role when 'owner' then 0 when 'admin' then 1 when 'editor' then 2
                       when 'coordinator' then 3 else 4 end,
           u.email;
$$;

revoke all on function public.event_members_list(uuid) from public, anon;
grant execute on function public.event_members_list(uuid) to authenticated;

commit;

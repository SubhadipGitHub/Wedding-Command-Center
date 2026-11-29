-- Rituals that don't duplicate, and don't leave their tasks behind
-- ------------------------------------------------------------------
-- Two gaps in 20261017, found after the first wedding set up its rituals:
--
--   1. Set up rituals made a new ceremony even when the family had already
--      made one by hand with the same name ("Biye"), so the wedding got two
--      and the family deleted the new ones.
--   2. Deleting a ritual's ceremony left its unfinished tasks behind with no
--      ritual (ceremony_id set null), listed under "Whole wedding".
--
-- So:
--
--   ritual_templates.aliases   other names families use for a ritual:
--                        Gaye Holud is often just "Haldi", Biye "Wedding",
--                        Bou Bhaat "Reception". Seeded for the starter packs;
--                        app administrators edit them with the rest.
--   apply_traditions()   adopts an existing ceremony whose name matches the
--                        ritual's name or an alias (case- and space-
--                        insensitive, not already tied to a ritual) instead of
--                        creating a duplicate, and gives it the ritual's
--                        tasks. Returns rituals_linked too.
--   timeline_events_drop_tasks()   before a ceremony is deleted, its
--                        unfinished tasks made from templates go with it.
--                        Finished ones, and ones added by hand, are kept.
--   One-time repair      ceremonies already in a wedding whose name matches
--                        a ritual (or alias) of the wedding's traditions are
--                        linked to it, and template tasks left without a
--                        ceremony are put back under the matching one.
--                        Unfinished template tasks whose ritual has no
--                        ceremony left in the wedding are removed, which is
--                        what rule 2 would have done when it was deleted.
--   Index                timeline_events (ritual_template_id), which the
--                        performance advisor flagged as an unindexed foreign key.
--
-- Safe to re-run.

begin;

create index if not exists timeline_events_ritual_template_idx on public.timeline_events (ritual_template_id);

alter table public.ritual_templates add column if not exists aliases text[] not null default '{}';

-- Names families commonly use instead (only where nothing is set yet).
update public.ritual_templates r set aliases = a.names
  from (values
    ('hindu-bengali', 'gaye-holud', array['Haldi', 'Holud', 'Gaye Halud']),
    ('hindu-bengali', 'biye',       array['Wedding', 'Bengali Wedding', 'Bibaho', 'Shaadi']),
    ('hindu-bengali', 'bou-bhaat',  array['Reception', 'Bou Bhat', 'Boubhat']),
    ('hindu-bengali', 'aashirbaad', array['Ashirbad', 'Blessing']),
    ('hindu-bengali', 'bidaay',     array['Bidai', 'Vidaai']),
    ('hindu-north',   'pheras',     array['Wedding', 'Phere', 'Shaadi']),
    ('hindu-north',   'reception',  array['Wedding Reception']),
    ('hindu-north',   'sagai',      array['Engagement', 'Ring Ceremony']),
    ('hindu-south',   'muhurtham',  array['Wedding', 'Kalyanam', 'Vivaham']),
    ('hindu-south',   'nischayathartham', array['Engagement']),
    ('hindu-marathi', 'lagna',      array['Wedding', 'Lagn']),
    ('hindu-marathi', 'halad',      array['Haldi']),
    ('hindu-marathi', 'sakhar-puda', array['Engagement']),
    ('hindu-gujarati', 'hast-milap', array['Wedding', 'Lagna']),
    ('hindu-gujarati', 'pithi',     array['Haldi']),
    ('hindu-gujarati', 'garba',     array['Sangeet', 'Sangeet Sandhya']),
    ('hindu-gujarati', 'chandlo-matli', array['Engagement']),
    ('muslim',        'nikah',      array['Wedding', 'Nikaah']),
    ('muslim',        'mangni',     array['Engagement']),
    ('muslim',        'manjha',     array['Haldi', 'Ubtan']),
    ('christian',     'church',     array['Wedding', 'Church Wedding', 'Ceremony']),
    ('sikh',          'anand-karaj', array['Wedding']),
    ('sikh',          'maiyan',     array['Haldi', 'Vatna']),
    ('sikh',          'kurmai',     array['Engagement'])
  ) as a(tradition, slug, names)
 where r.tradition_id = a.tradition and r.slug = a.slug and r.aliases = '{}';

-- Does a ceremony's name match this ritual, by name or alias?
create or replace function public.ritual_name_matches(p_name text, p_ritual_name text, p_aliases text[])
returns boolean
language sql
immutable
set search_path = public, pg_temp
as $$
  select lower(btrim(p_name)) = lower(btrim(p_ritual_name))
      or exists (select 1 from unnest(coalesce(p_aliases, '{}')) a where lower(btrim(a)) = lower(btrim(p_name)));
$$;
revoke all on function public.ritual_name_matches(text, text, text[]) from public, anon, authenticated;

-- 1. Adopt, don't duplicate ---------------------------------------------------------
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
  v_linked      integer := 0;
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

    -- A ceremony the family already made by hand under the same name is
    -- adopted rather than duplicated: it gets this ritual's tasks.
    if v_ceremony is null then
      select e.event_id into v_ceremony
        from public.timeline_events e
       where e.owner_event_id = p_event and e.ritual_template_id is null
         and public.ritual_name_matches(e.name, r.name, r.aliases)
       order by (lower(btrim(e.name)) = lower(btrim(r.name))) desc, e.event_date nulls last
       limit 1;
      if v_ceremony is not null then
        update public.timeline_events set ritual_template_id = r.id where event_id = v_ceremony;
        v_linked := v_linked + 1;
      end if;
    end if;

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

  return jsonb_build_object('rituals_added', v_added, 'rituals_existing', v_existing, 'rituals_linked', v_linked, 'tasks_added', v_tasks);
end;
$$;

revoke all on function public.apply_traditions(uuid, text[], uuid[]) from public, anon;
grant execute on function public.apply_traditions(uuid, text[], uuid[]) to authenticated;

-- 2. A deleted ritual takes its unfinished template tasks with it -------------------
create or replace function public.timeline_events_drop_tasks()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  delete from public.tasks
   where ceremony_id = old.event_id
     and auto and template_id is not null
     and status in ('todo', 'doing');
  return old;
end;
$$;
revoke all on function public.timeline_events_drop_tasks() from public, anon, authenticated;
drop trigger if exists timeline_events_drop_tasks_trg on public.timeline_events;
create trigger timeline_events_drop_tasks_trg before delete on public.timeline_events
  for each row execute function public.timeline_events_drop_tasks();

-- 3. One-time repair -------------------------------------------------------------------
-- Link hand-made ceremonies to the ritual of the same name in the wedding's traditions.
update public.timeline_events e
   set ritual_template_id = r.id
  from public.events ev, public.ritual_templates r
 where e.owner_event_id = ev.id
   and e.ritual_template_id is null
   and r.id = (
     -- One ritual per ceremony: an exact name beats an alias, then the
     -- wedding's own order of traditions.
     select r2.id from public.ritual_templates r2
      where r2.tradition_id = any (ev.tradition_ids)
        and public.ritual_name_matches(e.name, r2.name, r2.aliases)
        and not exists (select 1 from public.timeline_events x where x.owner_event_id = ev.id and x.ritual_template_id = r2.id)
      order by (lower(btrim(r2.name)) = lower(btrim(e.name))) desc, array_position(ev.tradition_ids, r2.tradition_id), r2.day_offset
      limit 1
   );

-- Put orphaned template tasks back under their ritual's ceremony.
update public.tasks t
   set ceremony_id = e.event_id
  from public.task_templates tt, public.timeline_events e
 where t.ceremony_id is null
   and t.auto and t.template_id = tt.id
   and tt.ritual_template_id is not null
   and e.owner_event_id = t.event_id
   and e.ritual_template_id = tt.ritual_template_id
   and not exists (
     select 1 from public.tasks d
      where d.event_id = t.event_id and d.template_id = t.template_id and d.ceremony_id = e.event_id and d.auto
   );

-- What's still loose belonged to a ritual the wedding deleted: remove the
-- unfinished ones, as the delete would now have done. Finished ones stay.
delete from public.tasks t
 using public.task_templates tt
 where t.ceremony_id is null
   and t.auto and t.template_id = tt.id
   and tt.ritual_template_id is not null
   and t.status in ('todo', 'doing')
   and not exists (select 1 from public.timeline_events e where e.owner_event_id = t.event_id and e.ritual_template_id = tt.ritual_template_id);

commit;

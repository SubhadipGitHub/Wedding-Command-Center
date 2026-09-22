-- The invitation itself: hero, wording, music, a gallery and a quiz
-- ------------------------------------------------------------------
-- Until now the guest page was a form with the couple's names typed into the
-- code. This moves everything a guest *reads* before they reply into the
-- wedding's own row, so a second wedding in the same project shows its own
-- names, its own photo and its own music, and the family edits all of it from
-- the Invitation tab rather than asking for a deploy.
--
--   events                  couple names, date line, tagline, hero photo (with
--                           an optional different photo per guest category),
--                           music, and whether the scroll opening is shown
--   event_gallery           "Our moments": pasted photo links with captions
--   event_quiz_questions    trivia (has a right answer) and polls (don't)
--   guest_quiz_answers      one answer per guest per question, final once given
--
-- Media is pasted links only — no Storage bucket. The guest page never reads a
-- table: it gets all of this through four new token-gated functions, the same
-- way it already gets its ceremonies and room.
--
-- Safe to re-run.

begin;

-- ------------------------------------------------------------------
-- 1. The wedding's own wording and media
-- ------------------------------------------------------------------
-- Covered by the existing events_update policy: admins and the owner only.

alter table public.events add column if not exists couple_names           text;
alter table public.events add column if not exists invite_date_line       text;
alter table public.events add column if not exists invite_tagline          text;
alter table public.events add column if not exists hero_image_url          text;
alter table public.events add column if not exists hero_image_by_category  jsonb not null default '{}'::jsonb;
alter table public.events add column if not exists music_url               text;
alter table public.events add column if not exists music_title             text;
alter table public.events add column if not exists invite_gate_enabled     boolean not null default true;

-- Links only, and only https: the page is served over https, so anything else
-- is either blocked as mixed content or a `javascript:` URL in an <img>.
do $$
begin
  if not exists (select 1 from pg_constraint
                 where conrelid = 'public.events'::regclass and conname = 'events_hero_image_url_https') then
    alter table public.events add constraint events_hero_image_url_https
      check (hero_image_url is null or hero_image_url ~ '^https://');
  end if;
  if not exists (select 1 from pg_constraint
                 where conrelid = 'public.events'::regclass and conname = 'events_music_url_https') then
    alter table public.events add constraint events_music_url_https
      check (music_url is null or music_url ~ '^https://');
  end if;
  if not exists (select 1 from pg_constraint
                 where conrelid = 'public.events'::regclass and conname = 'events_hero_by_category_object') then
    alter table public.events add constraint events_hero_by_category_object
      check (jsonb_typeof(hero_image_by_category) = 'object');
  end if;
end $$;

-- ------------------------------------------------------------------
-- 2. Gallery
-- ------------------------------------------------------------------

create table if not exists public.event_gallery (
  id          uuid primary key default gen_random_uuid(),
  event_id    uuid not null references public.events(id) on delete cascade,
  image_url   text not null check (image_url ~ '^https://'),
  caption     text,
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now()
);

create index if not exists event_gallery_event_idx on public.event_gallery (event_id, sort_order);

-- ------------------------------------------------------------------
-- 3. Quiz
-- ------------------------------------------------------------------

create table if not exists public.event_quiz_questions (
  id             uuid primary key default gen_random_uuid(),
  event_id       uuid not null references public.events(id) on delete cascade,
  kind           text not null check (kind in ('trivia', 'poll')),
  prompt         text not null check (length(btrim(prompt)) > 0),
  options        text[] not null check (cardinality(options) between 2 and 6),
  correct_index  integer,
  sort_order     integer not null default 0,
  active         boolean not null default true,
  created_at     timestamptz not null default now(),
  -- Trivia has exactly one right option, inside the list; a poll has none.
  constraint event_quiz_questions_answer_shape check (
    (kind = 'poll' and correct_index is null)
    or (kind = 'trivia' and correct_index is not null
        and correct_index >= 0 and correct_index < cardinality(options))
  )
);

create index if not exists event_quiz_questions_event_idx on public.event_quiz_questions (event_id, sort_order);

-- guests.id is text in this project, so the reference is too.
create table if not exists public.guest_quiz_answers (
  guest_id     text not null references public.guests(id) on delete cascade,
  question_id  uuid not null references public.event_quiz_questions(id) on delete cascade,
  choice       integer not null check (choice >= 0),
  answered_at  timestamptz not null default now(),
  primary key (guest_id, question_id)
);

create index if not exists guest_quiz_answers_question_idx on public.guest_quiz_answers (question_id);

-- ------------------------------------------------------------------
-- 4. Who can reach the new tables
-- ------------------------------------------------------------------
-- The same four-policy shape as every other event-scoped table. Answers are
-- read-only from the deck: the only writer is rsvp_quiz_answer() below, so an
-- editor cannot quietly change a guest's answer.

alter table public.event_gallery        enable row level security;
alter table public.event_quiz_questions enable row level security;
alter table public.guest_quiz_answers   enable row level security;

revoke all on table public.event_gallery        from anon;
revoke all on table public.event_quiz_questions from anon;
revoke all on table public.guest_quiz_answers   from anon;

do $$
declare
  t text;
begin
  foreach t in array array['event_gallery', 'event_quiz_questions'] loop
    execute format('drop policy if exists %I on public.%I', t || '_read', t);
    execute format('drop policy if exists %I on public.%I', t || '_insert', t);
    execute format('drop policy if exists %I on public.%I', t || '_update', t);
    execute format('drop policy if exists %I on public.%I', t || '_delete', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using (public.can_read_event(event_id))',
      t || '_read', t);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (public.can_write_event(event_id))',
      t || '_insert', t);
    execute format(
      'create policy %I on public.%I for update to authenticated using (public.can_write_event(event_id)) with check (public.can_write_event(event_id))',
      t || '_update', t);
    execute format(
      'create policy %I on public.%I for delete to authenticated using (public.can_write_event(event_id))',
      t || '_delete', t);
  end loop;
end $$;

drop policy if exists guest_quiz_answers_read on public.guest_quiz_answers;
create policy guest_quiz_answers_read on public.guest_quiz_answers
  for select to authenticated
  using (exists (
    select 1 from public.event_quiz_questions q
    where q.id = question_id and public.can_read_event(q.event_id)
  ));

-- ------------------------------------------------------------------
-- 5. What the guest page reads
-- ------------------------------------------------------------------
-- All four derive the wedding from the guest row behind the token, never from
-- anything the caller passes, so a link only ever reaches its own wedding.

drop function if exists public.rsvp_invitation(uuid);
create function public.rsvp_invitation(p_token uuid)
returns table (
  event_name      text,
  couple_names    text,
  date_line       text,
  tagline         text,
  hero_image_url  text,
  music_url       text,
  music_title     text,
  gate_enabled    boolean,
  wedding_date    date,
  location        text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select e.name,
         e.couple_names,
         e.invite_date_line,
         e.invite_tagline,
         -- A category's own photo when the family set one, the wedding's
         -- otherwise. Filtered to https here too: the jsonb has no per-key check.
         coalesce(
           nullif(case when (e.hero_image_by_category ->> g.category) ~ '^https://'
                       then e.hero_image_by_category ->> g.category end, ''),
           e.hero_image_url
         ),
         e.music_url,
         e.music_title,
         e.invite_gate_enabled,
         e.wedding_date,
         e.location
  from public.guests g
  join public.events e on e.id = g.event_id
  where g.rsvp_token = p_token;
$$;

drop function if exists public.rsvp_gallery(uuid);
create function public.rsvp_gallery(p_token uuid)
returns table (
  image_url  text,
  caption    text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p.image_url, p.caption
  from public.guests g
  join public.event_gallery p on p.event_id = g.event_id
  where g.rsvp_token = p_token
  order by p.sort_order, p.created_at;
$$;

-- The right answer and everyone else's picks are only returned once this
-- guest has answered, so they cannot be read off the network tab first. The
-- counts are totals per option; no other guest's name ever leaves the table.
drop function if exists public.rsvp_quiz(uuid);
create function public.rsvp_quiz(p_token uuid)
returns table (
  question_id    uuid,
  kind           text,
  prompt         text,
  options        text[],
  my_choice      integer,
  correct_index  integer,
  counts         integer[]
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select q.id,
         q.kind,
         q.prompt,
         q.options,
         a.choice,
         case when a.choice is not null then q.correct_index end,
         case when a.choice is not null then (
           select array_agg(coalesce(c.n, 0)::integer order by i)
           from generate_series(0, cardinality(q.options) - 1) as i
           left join (
             select x.choice, count(*) as n
             from public.guest_quiz_answers x
             where x.question_id = q.id
             group by x.choice
           ) c on c.choice = i
         ) end
  from public.guests g
  join public.event_quiz_questions q on q.event_id = g.event_id and q.active
  left join public.guest_quiz_answers a on a.question_id = q.id and a.guest_id = g.id
  where g.rsvp_token = p_token
  order by q.sort_order, q.created_at;
$$;

-- One answer per question, final once given: the reveal is the fun, and a
-- guest who could re-pick after seeing the answer would make the score
-- meaningless. A second call returns the first answer's result unchanged.
drop function if exists public.rsvp_quiz_answer(uuid, uuid, integer);
create function public.rsvp_quiz_answer(p_token uuid, p_question uuid, p_choice integer)
returns table (
  question_id    uuid,
  kind           text,
  prompt         text,
  options        text[],
  my_choice      integer,
  correct_index  integer,
  counts         integer[]
)
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_guest   text;
  v_options integer;
begin
  select g.id into v_guest
  from public.guests g
  where g.rsvp_token = p_token;
  if v_guest is null then
    raise exception 'invitation not found' using errcode = 'P0002';
  end if;

  select cardinality(q.options) into v_options
  from public.event_quiz_questions q
  join public.guests g on g.event_id = q.event_id
  where q.id = p_question and q.active and g.id = v_guest;
  if v_options is null then
    raise exception 'question not found' using errcode = 'P0002';
  end if;

  if p_choice is null or p_choice < 0 or p_choice >= v_options then
    raise exception 'choice out of range' using errcode = '22023';
  end if;

  insert into public.guest_quiz_answers (guest_id, question_id, choice)
  values (v_guest, p_question, p_choice)
  on conflict on constraint guest_quiz_answers_pkey do nothing;

  return query
    select r.* from public.rsvp_quiz(p_token) r where r.question_id = p_question;
end;
$$;

-- Supabase grants EXECUTE to anon by name as well as to PUBLIC, so both go.
-- Then the four are handed back to anon on purpose: a signed-out caller holding
-- a token is the whole guest portal.
revoke all on function public.rsvp_invitation(uuid)                    from public, anon;
revoke all on function public.rsvp_gallery(uuid)                       from public, anon;
revoke all on function public.rsvp_quiz(uuid)                          from public, anon;
revoke all on function public.rsvp_quiz_answer(uuid, uuid, integer)    from public, anon;
grant execute on function public.rsvp_invitation(uuid)                 to anon, authenticated;
grant execute on function public.rsvp_gallery(uuid)                    to anon, authenticated;
grant execute on function public.rsvp_quiz(uuid)                       to anon, authenticated;
grant execute on function public.rsvp_quiz_answer(uuid, uuid, integer) to anon, authenticated;

commit;

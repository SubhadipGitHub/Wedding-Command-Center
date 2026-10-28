-- More than one person guests can call
-- ------------------------------------------------------------------
-- 20261004 gave the invitation one contact and one cab-desk number. A family
-- wedding has several people a guest might ring — a parent, the couple, an
-- aunt who knows every cousin — so the contact becomes a short list:
--
--   events.invite_contacts  jsonb array, at most four, in the order shown:
--                           [{ "name": "…", "phone": "…",
--                              "whatsapp": true, "cabs": false }, …]
--                           `cabs` marks who answers on the Travel & cab tab.
--
-- The single-contact columns from 20261004 (invite_contact_name/_phone/
-- _whatsapp, transport_contact_phone) are left in place but no longer read
-- by the app; the list is filled from them once, on the way in. Dropping them
-- is a separate decision.
--
-- rsvp_invitation gains a `contacts` column. Covered by the existing
-- events_update policy, as before.
--
-- Safe to re-run.

begin;

-- ------------------------------------------------------------------
-- 1. The list, and what it may hold
-- ------------------------------------------------------------------
-- Every number goes into a tel: link on every guest's page, so each entry is
-- held to the same shape as 20261004's single number.

create or replace function public.invite_contacts_valid(p jsonb)
returns boolean
language sql
immutable
set search_path = public, pg_temp
as $$
  select jsonb_typeof(p) = 'array'
     and jsonb_array_length(p) <= 4
     and not exists (
       select 1
       from jsonb_array_elements(p) as x
       where jsonb_typeof(x) <> 'object'
          or coalesce(x ->> 'phone', '') !~ '^\+?[0-9 ()-]{7,20}$'
          or length(btrim(coalesce(x ->> 'name', ''))) not between 1 and 60
          or jsonb_typeof(coalesce(x -> 'whatsapp', 'true'::jsonb)) <> 'boolean'
          or jsonb_typeof(coalesce(x -> 'cabs', 'false'::jsonb)) <> 'boolean'
     );
$$;

do $$
begin
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'events' and column_name = 'invite_contacts'
  ) then
    alter table public.events add column invite_contacts jsonb not null default '[]'::jsonb;

    -- Carry over what 20261004 held, once: the contact first, then the cab
    -- desk if it was a different number.
    update public.events e
       set invite_contacts = (
         select coalesce(jsonb_agg(c order by ord), '[]'::jsonb)
         from (
           select 1 as ord,
                  jsonb_build_object(
                    'name', coalesce(nullif(btrim(e.invite_contact_name), ''), 'The family'),
                    'phone', e.invite_contact_phone,
                    'whatsapp', coalesce(e.invite_contact_whatsapp, true),
                    'cabs', e.transport_contact_phone is null) as c
           where e.invite_contact_phone is not null
           union all
           select 2,
                  jsonb_build_object('name', 'Cab desk', 'phone', e.transport_contact_phone,
                                     'whatsapp', true, 'cabs', true)
           where e.transport_contact_phone is not null
             and e.transport_contact_phone is distinct from e.invite_contact_phone
         ) s
       )
     where e.invite_contact_phone is not null or e.transport_contact_phone is not null;
  end if;

  if not exists (select 1 from pg_constraint
                 where conrelid = 'public.events'::regclass and conname = 'events_invite_contacts_valid') then
    alter table public.events add constraint events_invite_contacts_valid
      check (public.invite_contacts_valid(invite_contacts));
  end if;
end $$;

-- ------------------------------------------------------------------
-- 2. What the guest page reads
-- ------------------------------------------------------------------
-- 20261004's columns plus `contacts`. The return type changes, so a drop and
-- a re-create, and the grant is restated.

drop function if exists public.rsvp_invitation(uuid);
create function public.rsvp_invitation(p_token uuid)
returns table (
  event_name        text,
  couple_names      text,
  date_line         text,
  tagline           text,
  hero_image_url    text,
  music_url         text,
  music_title       text,
  gate_enabled      boolean,
  wedding_date      date,
  location          text,
  contact_name      text,
  contact_phone     text,
  contact_whatsapp  boolean,
  transport_phone   text,
  transport_note    text,
  rsvp_open         boolean,
  reply_by          date,
  contacts          jsonb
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
         coalesce(
           nullif(case when (e.hero_image_by_category ->> g.category) ~ '^https://'
                       then e.hero_image_by_category ->> g.category end, ''),
           e.hero_image_url
         ),
         e.music_url,
         e.music_title,
         e.invite_gate_enabled,
         e.wedding_date,
         e.location,
         e.invite_contact_name,
         e.invite_contact_phone,
         e.invite_contact_whatsapp,
         e.transport_contact_phone,
         e.transport_guest_note,
         e.rsvp_open,
         e.rsvp_reply_by,
         e.invite_contacts
  from public.guests g
  join public.events e on e.id = g.event_id
  where g.rsvp_token = p_token;
$$;

revoke all on function public.rsvp_invitation(uuid) from public, anon;
grant execute on function public.rsvp_invitation(uuid) to anon, authenticated;

-- Used only by the check constraint, which runs as whoever saves the event.
revoke all on function public.invite_contacts_valid(jsonb) from public, anon;
grant execute on function public.invite_contacts_valid(jsonb) to authenticated, service_role;

commit;

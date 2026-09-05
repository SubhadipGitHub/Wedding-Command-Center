-- Invite message templates, edited from the Profile tab
-- ------------------------------------------------------------------
-- The RSVP invite text used to be hardcoded in rsvpWhatsAppUrl(), so changing
-- a word meant a deploy. This moves it into a table: several templates, one of
-- them active, and the active one is what the Guests tab sends.
--
-- Three placeholders are substituted per guest when the message is built:
--   {{name}}       the guest's name
--   {{rsvp_link}}  their personal RSVP URL
--   {{video}}      the template's video link, if it has one
--
-- On the video: a wa.me link can only carry text — WhatsApp has no parameter
-- for attaching a file — so {{video}} puts a *link* in the message, which
-- WhatsApp renders as a preview card. The app additionally offers a share-sheet
-- route on phones that attaches the real file; that needs a direct file URL,
-- not a YouTube or Drive page.

begin;

create table if not exists public.message_templates (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  body       text not null,
  video_url  text,
  is_active  boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.message_templates enable row level security;

-- Same gate as every other table: only the family_members allowlist.
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'message_templates' and policyname = 'message_templates_all'
  ) then
    create policy message_templates_all on public.message_templates
      for all using (is_family_member()) with check (is_family_member());
  end if;
end $$;

-- At most one active template, enforced here rather than trusted to the UI.
create unique index if not exists message_templates_one_active
  on public.message_templates (is_active)
  where is_active;

-- Switching the active template is two writes that must not be seen apart, and
-- the order matters: clear first, or the partial unique index above rejects the
-- second row. Security invoker, so the RLS policy still applies to the caller.
create or replace function public.set_active_message_template(p_id uuid)
returns void
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  update public.message_templates set is_active = false, updated_at = now() where is_active;
  update public.message_templates set is_active = true,  updated_at = now() where id = p_id;
end;
$$;

grant execute on function public.set_active_message_template(uuid) to authenticated;

-- Seed: the message the app sent before this table existed, so behaviour is
-- unchanged on day one, plus an example showing where a video link would go.
insert into public.message_templates (name, body, video_url, is_active)
select 'Invite — default',
       E'Hi {{name}}! We\'re getting married on 10–13 December 2026 in Kolkata, and we\'d love to have you there.\n\nPlease confirm your RSVP here (this link is just for you):\n{{rsvp_link}}\n\n— Subhadip & Sneha',
       null,
       true
where not exists (select 1 from public.message_templates);

insert into public.message_templates (name, body, video_url, is_active)
select 'Invite — with video',
       E'Hi {{name}}! We\'re getting married on 10–13 December 2026 in Kolkata 🎉\n\nWe made you something:\n{{video}}\n\nPlease confirm your RSVP here (this link is just for you):\n{{rsvp_link}}\n\n— Subhadip & Sneha',
       null,
       false
where not exists (select 1 from public.message_templates where name = 'Invite — with video');

commit;

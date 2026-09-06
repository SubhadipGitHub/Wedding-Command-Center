-- Take the new functions out of reach of the anon key
-- ------------------------------------------------------------------
-- Supabase exposes every function in `public` as a REST endpoint, and
-- Postgres grants EXECUTE to PUBLIC by default. So the helpers added by
-- 20260911 — which were only ever meant to be granted to `authenticated` —
-- also ended up callable by the anon key that ships in the browser, and the
-- database linter flags each one.
--
-- Nothing was actually reachable through them: every one of these either
-- returns the caller's own role (null for a caller who isn't signed in) or
-- checks `auth.uid()` and refuses. But an endpoint that exists only to say
-- "no" is still an endpoint, so the default grant is withdrawn and the
-- explicit `authenticated` grant is what remains.
--
-- Two of them are trigger functions, which have no business being callable
-- at all — they lose the grant entirely.
--
-- Note the `from public, anon`: Supabase's default privileges grant EXECUTE to
-- `anon` by name as well as to PUBLIC, so revoking from PUBLIC alone leaves the
-- endpoint standing. Verified on the project rather than assumed — the first
-- attempt at this file revoked only PUBLIC and changed nothing.
--
-- Deliberately untouched: `rsvp_lookup`, `rsvp_submit`, `rsvp_events` and
-- `rsvp_room` keep their anon grant. The whole guest portal is a signed-out
-- caller holding a token, and those four are how it works.

begin;

-- The policy predicates. Internal to Row Level Security; no caller needs them.
revoke all on function public.event_role(uuid)      from public, anon;
revoke all on function public.can_read_event(uuid)  from public, anon;
revoke all on function public.can_write_event(uuid) from public, anon;
revoke all on function public.can_admin_event(uuid) from public, anon;
revoke all on function public.is_event_owner(uuid)  from public, anon;

grant execute on function public.event_role(uuid)      to authenticated;
grant execute on function public.can_read_event(uuid)  to authenticated;
grant execute on function public.can_write_event(uuid) to authenticated;
grant execute on function public.can_admin_event(uuid) to authenticated;
grant execute on function public.is_event_owner(uuid)  to authenticated;

-- The app's own calls. Each already refuses a signed-out caller; now the
-- endpoint isn't there for one either.
revoke all on function public.create_event(text, date, text)      from public, anon;
revoke all on function public.my_events()                          from public, anon;
revoke all on function public.event_members_list(uuid)             from public, anon;
revoke all on function public.invite_to_event(uuid, text, text)    from public, anon;
revoke all on function public.claim_my_invitations()               from public, anon;
revoke all on function public.transfer_event_ownership(uuid, uuid) from public, anon;
revoke all on function public.set_active_message_template(uuid)    from public, anon;

grant execute on function public.create_event(text, date, text)      to authenticated;
grant execute on function public.my_events()                          to authenticated;
grant execute on function public.event_members_list(uuid)             to authenticated;
grant execute on function public.invite_to_event(uuid, text, text)    to authenticated;
grant execute on function public.claim_my_invitations()               to authenticated;
grant execute on function public.transfer_event_ownership(uuid, uuid) to authenticated;
grant execute on function public.set_active_message_template(uuid)    to authenticated;

-- Trigger functions. Postgres rejects a direct call anyway ("trigger functions
-- can only be called as triggers"), but they shouldn't be published as REST
-- endpoints to find that out.
revoke all on function public.room_assignments_set_event()   from public, anon, authenticated;
revoke all on function public.timeline_events_check_parent() from public, anon, authenticated;

-- Left over from the single-tenant allowlist. No policy calls it any more —
-- 20260911 replaced every one of them — so it goes out of the exposed API too.
-- The function and the `family_members` table stay, as the record of who had
-- access before the migration.
do $$
begin
  if to_regproc('public.is_family_member') is not null then
    revoke all on function public.is_family_member() from public, anon, authenticated;
  end if;
end $$;

commit;

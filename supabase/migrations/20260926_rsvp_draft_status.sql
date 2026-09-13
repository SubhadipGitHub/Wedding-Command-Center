-- A fourth RSVP status: draft, meaning "we haven't sent them their link yet"
-- ------------------------------------------------------------------
-- Until now a guest went straight to `pending` the moment they were typed in,
-- so `pending` meant two different things at once: "invited, waiting on them"
-- and "in the list, nobody has contacted them". The list of people still owed
-- an invitation was therefore not answerable from the data.
--
--   draft      → in the list, invitation not sent
--   pending    → link sent, no reply yet
--   confirmed  → they're coming
--   declined   → they're not
--
-- The deck moves a guest off `draft` the moment *Send RSVP link on WhatsApp*
-- is used on their row, and only from a status outside the reply cycle: a
-- guest who already confirmed or declined keeps their answer if the link is
-- sent again.
--
-- Nothing is rewritten here. Rows that already say `pending` stay `pending`,
-- because the database cannot tell which of them were really sent a link and
-- guessing would either re-open settled invitations or hide unsent ones. Sort
-- the existing list out from the Guests tab: select the rows nobody has
-- messaged and bulk-edit RSVP status to Draft.

begin;

-- New rows land in draft. Every insert the app makes names the status
-- explicitly, so this is for anything written straight against the table.
alter table public.guests
  alter column rsvp_status set default 'draft';

-- The column has never had a vocabulary, which is how a typo in a bulk upload
-- could have produced a status nothing in the app knows how to colour.
update public.guests set rsvp_status = 'draft' where rsvp_status is null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.guests'::regclass and conname = 'guests_rsvp_status_check'
  ) then
    alter table public.guests
      add constraint guests_rsvp_status_check
      check (rsvp_status is null or rsvp_status in ('draft', 'pending', 'confirmed', 'declined'));
  end if;
end $$;

commit;

-- rsvp_submit() is deliberately untouched: it still only ever writes
-- 'confirmed' or 'declined', so a guest who opens a link we never sent them
-- (forwarded by another guest, say) replies normally and their draft ends.

# Wedding Command Deck

Multi-user Rooms / Guests / Vendors / Overview / Calendar tracker for the Dutta wedding (Dec 10–13, 2026). Next.js 16 (App Router) + Supabase (Postgres + Auth), deployed to Vercel.

The source of truth is the GitHub repo `SubhadipGitHub/Wedding-Command-Center`, which Vercel builds from on every push to `main`.

## Live app

https://wedding-command-center-orcin.vercel.app

(The `*-subhadipgithubs-projects.vercel.app` alias sits behind Vercel deployment protection and 302s for anyone not signed in to the team, so guest RSVP links must use the `-orcin` domain above.)

## Stack

- Next.js 16.3.4, App Router, single client component (`app/page.tsx`)
- Supabase Postgres + Auth (magic-link sign-in), Row Level Security via a `family_members` allowlist
- lucide-react icons, self-hosted Fraunces + Inter fonts, CSS-custom-property design tokens in `app/globals.css`
- Deployed on Vercel, team `subhadipgithubs-projects`, project `wedding-command-deck`

## Local development

```
npm install
npm run dev
```

`.env.local` already has the Supabase project URL and *publishable* (anon) key — safe to keep in this file since real access control is enforced server-side by Postgres RLS, not by keeping this key secret. Sign-in uses Supabase magic links; only emails on the `family_members` allowlist (currently Subhadip and Sadananda Dutta) can read or write data.

## Structure

- `app/page.tsx` — the family-facing application (all five tabs: Overview, Calendar, Rooms, Guests, Vendors)
- `app/rsvp/[token]/` — the public, per-guest RSVP form (no sign-in; see "Guest RSVP portal" below)
- `app/layout.tsx` — root layout, font loading
- `app/globals.css` — design tokens, animations, layout shell
- `lib/supabaseClient.ts` — Supabase client setup

## Data model (Supabase)

- `hotels`, `room_bookings` (one row per accommodation booking, date-range based), `room_assignments` (guest ↔ booking, whole-stay or per-night), `guests`, `vendors`, `timeline_events`
- `timeline_events` is one row per ceremony, keyed by the same slug stored in `guests.events_invited`. Alongside the venue/date/dress-code detail it carries `hero_image_url` — a link to a hosted photo that becomes the banner for that ceremony on the guest's RSVP page. Leave it blank and the page draws its own illustration for the ceremony instead.
- A guest is linked to a room through their **party**: the Rooms tab assigns `parties` to numbered slots in `room_assignments`, and `guests.party_id` is what ties a person to that. (An older per-guest path sets `room_assignments.guest_id` directly; both are honoured.) `hotels.location` is free text — either an address or a pasted map link — and both the admin and the guest page turn it into a Maps URL at render time.
- `room_blocks_archived_20260901` is a leftover archive table from an earlier per-date booking model — safe to drop once the range-booking model has been in use a while

## Guest RSVP portal

Each guest row has an unguessable `rsvp_token` (uuid). Their personal link is:

```
https://wedding-command-center-orcin.vercel.app/rsvp/<rsvp_token>
```

From the Guests tab, the row menu offers **Copy RSVP link**, **Send RSVP link on WhatsApp** (pre-written invite message), and **Preview their RSVP page**. Once a guest replies, the RSVP cell shows `self-replied <date>` with their headcount and stay dates.

### Why a guest link cannot see the rest of the app

- `guests` (and every other table) stays behind the existing RLS policy `is_family_member()`, so the anon key reads **zero** rows directly — verified: as `anon`, `select * from guests` returns 0 rows.
- The RSVP page never queries a table. It calls two `SECURITY DEFINER` functions that take the token, resolve exactly one row, and return/update a fixed guest-safe column list:
  - `rsvp_lookup(uuid)` — name, invited count, invited events, and their own previous answers. No id, no contact, no room/vendor/cost data.
  - `rsvp_submit(uuid, ...)` — writes only status, headcount, events, accommodation, arrival/departure, plate, message. Headcount is clamped to `invited_count`, events are intersected with what they were invited to (a guest can narrow, never widen), free text is length-capped, and status must be `confirmed` or `declined`.
- `anon` is granted execute on those two functions and nothing else.

### Migrations

Applied in filename order. There is no migration runner — paste the file into the Supabase SQL editor (Dashboard → SQL Editor → New query) and run it, then note the date here. Every file is idempotent, so re-running one is safe.

| File | Applied |
| --- | --- |
| `001_room_capacity.sql` | 2026-09-05 |
| `20260905_guest_rsvp_portal.sql` | 2026-09-05 |
| `20260906_guest_category_travel.sql` | 2026-09-05 |
| `20260907_event_details.sql` | superseded by 20260908 — never applied on its own |
| `20260908_event_media.sql` | 2026-09-05 |
| `20260909_guest_room_view.sql` | 2026-09-05 |
| `20260910_message_templates.sql` | 2026-09-05 |

`20260908_event_media.sql` stands alone: it repeats everything 20260907 adds, so running just that one file brings the project fully up to date either way — which is what happened here, so 20260907 was never needed separately. It also adds `hero_image_url`, and creates a `timeline_events` row for any slug a guest is invited to that has no event behind it — that mismatch is what leaves an invitation showing no ceremonies.

`001_room_capacity.sql` lives one directory up (`supabase/`) rather than in `migrations/`, and had never been applied — which silently broke assigning a party to a room slot, because the app writes `room_assignments.headcount` and `room_bookings.room_capacity` and neither column existed.

The guest page no longer depends on it to show something: if `rsvp_events` is missing or returns nothing, the RSVP page falls back to the slugs on the guest's own row and still lists every ceremony they're invited to, minus the venue detail.

`20260909_guest_room_view.sql` adds `rsvp_room(token)`, the third guest-safe read. Once a party is assigned to a room in the Rooms tab, everyone in that party sees the hotel, room number and check-in/out dates on their own RSVP link. It deliberately returns no cost, no internal notes, and none of the other occupants' names.

`20260910_message_templates.sql` moves the invite wording out of the code. `message_templates` holds as many versions as you like; a partial unique index (`is_active` where `is_active`) means the database itself allows only one active row, and `set_active_message_template(id)` switches it in one call. Manage them under **Profile → Invite messages**. Templates substitute `{{name}}`, `{{rsvp_link}}` and `{{video}}`; a line containing only `{{video}}` is dropped when the template has no video. With no templates at all the app falls back to the wording it always used, so this is safe to ship ahead of the migration.

**On sending a video:** a WhatsApp click-to-chat link (`wa.me/…?text=`) can only carry text — there is no parameter that attaches a file, and no amount of code changes that. So `{{video}}` puts a *link* in the message, which WhatsApp renders as a preview card. For a real attachment the Guests row menu offers **Send with video** on phones, which hands the actual file to the OS share sheet; that path needs a direct, CORS-readable file URL (a public Supabase Storage `.mp4`, say — a YouTube or Drive page can't be fetched), and it can't pre-address the guest the way the text link does.

## Deploying

This repo is connected to GitHub (`SubhadipGitHub/Wedding-Command-Center`) and linked to the Vercel project **`wedding-command-center`** (team `subhadipgithubs-projects`). Pushing to `main` builds and deploys production automatically — no manual deploy step:

```
git push origin main
```

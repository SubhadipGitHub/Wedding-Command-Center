# Wedding Command Deck

Multi-user Rooms / Guests / Vendors / Overview / Calendar tracker for the Dutta wedding (Dec 10–13, 2026). Next.js 16 (App Router) + Supabase (Postgres + Auth), deployed to Vercel.

The source of truth is the GitHub repo `SubhadipGitHub/Wedding-Command-Center`, which Vercel builds from on every push to `main`.

## Live app

https://wedding-command-center-orcin.vercel.app

(The `*-subhadipgithubs-projects.vercel.app` alias sits behind Vercel deployment protection and 302s for anyone not signed in to the team, so guest RSVP links must use the `-orcin` domain above.)

## Stack

- Next.js 16.3.4, App Router, single client component (`app/page.tsx`)
- Supabase Postgres + Auth — Google sign-in, email + password, or a magic link. Row Level Security is keyed on event membership (see "Events, sharing and permissions")
- lucide-react icons, self-hosted Fraunces + Inter fonts, CSS-custom-property design tokens in `app/globals.css` (see "Theme and colour")
- Deployed on Vercel, team `subhadipgithubs-projects`, project `wedding-command-deck`

## Local development

```
npm install
npm run dev
```

`.env.local` already has the Supabase project URL and *publishable* (anon) key — safe to keep in this file since real access control is enforced server-side by Postgres RLS, not by keeping this key secret.

Sign-in offers three routes, all landing on the same Supabase session: **Google**, **email + password**, and a **magic link** (kept so accounts created before passwords existed still work). What an account can see is decided by which events it is a member of, not by an allowlist.

Google sign-in needs the provider switched on once per Supabase project: Dashboard → Authentication → Providers → Google, with the client id/secret from the Google Cloud console and this app's origins in the redirect allowlist. Until that is done the button reports it isn't enabled and the other two routes still work.

### Password strength

`lib/passwordPolicy.ts` is the single definition of "strong enough" — at least 8 characters, with a lowercase letter, an uppercase letter, a number and a symbol. `app/PasswordField.tsx` shows it as a live checklist wherever a password is set (create account, the reset-password page, Profile → Password) and the form's submit button stays disabled until every rule is met.

**Supabase is the one that actually decides.** These checks exist so someone finds out while typing instead of after a round trip, and so the message names the rule they missed. Keep them in step with Dashboard → Authentication → Providers → Email, which is where the minimum length and required character classes are really enforced; being stricter in the app than on the server is safe, being looser just means the server rejects something the app let through, which is handled.

Two things the server tells us that the app surfaces:

- **Rejecting a new password.** `signUp` and `updateUser` raise an `AuthWeakPasswordError` carrying `reasons` (`length`, `characters`, `pwned`). `describeWeakPassword()` turns those into a sentence. The error is recognised by duck-typing on `name`/`reasons` rather than by importing from `@supabase/auth-js`, which is a transitive dependency this app doesn't declare.
- **An existing password that has since become too weak.** `signInWithPassword` *succeeds* and reports it as `data.weakPassword` alongside the session — it does not refuse. The sign-in screen is about to unmount at that point, so the reasons go into `sessionStorage` and the app raises a dismissible banner on the next screen, pointing at Profile → Password. Signing in is never blocked on this.

**Leaked-password protection (HaveIBeenPwned) is a Pro-plan feature** and this project's organization is on the free plan, so it cannot be enabled and the database linter will keep reporting it. The `pwned` reason is handled in the code regardless, so it does the right thing if the project is ever upgraded. Minimum length and required character classes are available on free and are worth setting.

## Structure

- `app/page.tsx` — the signed-in application (Overview, Calendar, Rooms, Events, Guests, Vendors, Sharing, Profile)
- `app/AuthScreen.tsx` — sign in / create account: Google, email + password, magic link, password reset
- `app/PasswordField.tsx` — password input with a live rule checklist and a show/hide toggle
- `app/ThemeToggle.tsx` — light / match-device / dark, on every screen
- `app/CollapsibleSection.tsx` — a foldable block, open on desktop and folded on phones
- `app/reset-password/page.tsx` — where the "set a new password" email lands
- `app/EventPicker.tsx` — choose which event to open, or start a new one
- `app/MembersPanel.tsx` — the Sharing tab: who can reach this event and what they may do
- `app/rsvp/[token]/` — the public, per-guest RSVP form (no sign-in; see "Guest RSVP portal" below)
- `app/layout.tsx` — root layout, font loading
- `app/globals.css` — design tokens, animations, layout shell
- `lib/supabaseClient.ts` — Supabase client setup
- `lib/eventAccess.ts` — the role vocabulary and the capability checks the UI uses
- `lib/passwordPolicy.ts` — the password rules, and the mapping from Supabase's weak-password reasons to something readable
- `lib/theme.ts` — the theme choice, its storage, and the pre-paint script that stops a flash
- `lib/ui.ts` — the inline styles shared between `page.tsx` and the components above

## Data model (Supabase)

- `hotels`, `room_bookings` (one row per accommodation booking, date-range based), `room_assignments` (guest ↔ booking, whole-stay or per-night), `guests`, `vendors`, `timeline_events`
- `timeline_events` is one row per ceremony, keyed by the same slug stored in `guests.events_invited`. Alongside the venue/date/dress-code detail it carries `hero_image_url` — a link to a hosted photo that becomes the banner for that ceremony on the guest's RSVP page. Leave it blank and the page draws its own illustration for the ceremony instead.
- A guest is linked to a room through their **party**: the Rooms tab assigns `parties` to numbered slots in `room_assignments`, and `guests.party_id` is what ties a person to that. (An older per-guest path sets `room_assignments.guest_id` directly; both are honoured.) `hotels.location` is free text — either an address or a pasted map link — and both the admin and the guest page turn it into a Maps URL at render time.
- `room_blocks_archived_20260901` is a leftover archive table from an earlier per-date booking model — safe to drop once the range-booking model has been in use a while

## Theme and colour

One family — deep rose-maroon and saffron gold. The vibrancy comes from **gradients and depth** rather than from extra hues, and it is deliberately confined to the few places that anchor a screen: page heroes, the RSVP banner, primary buttons, the active nav row and selected states. Everything else stays flat, which is what stops it reading as a 2011 web app.

Tokens live in `app/globals.css` and nothing else defines a colour — the whole app, the RSVP portal and its hand-drawn SVG illustrations included, resolves through them. That is why dark mode was mostly a token swap rather than a rewrite.

### The three layers

```
:root                                     light; the only place every token is defined
@media (prefers-color-scheme: dark)       follows the device...
  :root:not([data-theme="light"])         ...unless the viewer chose light
:root[data-theme="dark"]                  an explicit choice wins in both directions
```

Only colour tokens are redefined for dark, so a newly added token is never silently missing in one theme — it inherits the light value until given a dark one.

`--color-on-primary` is text sitting on a primary-coloured fill. It exists because "white on the brand colour" stops being true once the brand colour lightens for dark mode. For the same reason, every fill that carries on-primary text uses `--gradient-primary` (which stays deep in both themes) rather than flat `--color-primary` (which does not).

### Choosing a theme

`ThemeToggle` is a three-way control — light / match my device / dark — in the sign-in card, the RSVP banner, the reset-password card and the deck sidebar. "Match my device" is the default and stores nothing; an explicit choice goes to `localStorage` under `wcd.theme`, per browser rather than per account, since a guest opening an RSVP link has no account.

`THEME_INIT_SCRIPT` (in `lib/theme.ts`) is inlined into `<head>` by the root layout and runs before the first paint, so someone who chose dark never sees a white flash. It is wrapped in a total try/catch — a throw there would block the page — and failing just falls back to following the device.

### Collapsible sections

`app/CollapsibleSection.tsx` wraps `<details>`/`<summary>`, so keyboard and screen-reader behaviour come for free and the content is in the HTML before hydration. The default differs by screen: **open on desktop, folded below 860px**, decided once on mount and then left to the reader — reopening on resize would fight whatever they had just chosen.

## Events, sharing and permissions

Everything in the deck belongs to an **event** — one wedding. An event is created by a user, who becomes its owner, and it is the unit of sharing: invite someone to an event and they see every guest, vendor, hotel, booking, room assignment and ceremony in it, and nothing from any other event.

| Table | What it holds |
| --- | --- |
| `events` | One wedding. `created_by`, name, date, location. |
| `event_members` | `(event_id, user_id, role)` — who can reach it and how. One owner per event, enforced by a partial unique index. |
| `event_invitations` | Someone invited by email who has no account yet. Turned into a membership by `claim_my_invitations()` on their first sign-in. |

Roles, from most to least:

| Role | Can |
| --- | --- |
| **Owner** | Everything, plus renaming or deleting the event and handing it to someone else. Exactly one per event. |
| **Admin** | All the wedding data, plus inviting people, changing their role and removing them. |
| **Editor** | Create, update and delete guests, vendors, hotels, bookings, rooms and ceremonies. No control over people. |
| **Viewer** | Read everything in the event. Nothing else. |

Every data table carries the id of the event it belongs to — `event_id`, except `timeline_events`, whose own `event_id` is already its ceremony slug, so it uses `owner_event_id`. Each table has four policies (select / insert / update / delete) that call `can_read_event()` or `can_write_event()` on that column. Those two, plus `can_admin_event()` and `is_event_owner()`, are `SECURITY DEFINER` and read `event_members` for `auth.uid()`, which is also why a policy *on* `event_members` can consult `event_members` without recursion.

The database is the gate; `lib/eventAccess.ts` is only there so the UI agrees with it. A viewer never sees an "Add guest" button, but the reason they can't add a guest is that Postgres refuses the insert.

Three things RLS can't express on its own are functions instead:

- `create_event(name, date, location)` — writes the event and its owner membership together. An event with no owner row would be unreachable by everyone, so there is deliberately no insert policy on `events`.
- `invite_to_event(event, email, role)` — resolving an email to an account means reading `auth.users`, which clients cannot. Adds the membership straight away if the account exists, otherwise records an invitation.
- `transfer_event_ownership(event, new_owner)` — demote-then-promote, in that order, so the one-owner index is never tripped.

A member can always remove themselves (Sharing → Leave). The owner cannot be removed, demoted, or have their role edited by anyone, including an admin — handing the event over is the only way out of being the owner.

## Guest RSVP portal

Each guest row has an unguessable `rsvp_token` (uuid). Their personal link is:

```
https://wedding-command-center-orcin.vercel.app/rsvp/<rsvp_token>
```

From the Guests tab, the row menu offers **Copy RSVP link**, **Send RSVP link on WhatsApp** (pre-written invite message), and **Preview their RSVP page**. Once a guest replies, the RSVP cell shows `self-replied <date>` with their headcount and stay dates.

### Why a guest link cannot see the rest of the app

- `guests` (and every other table) stays behind RLS — now keyed on event membership rather than the old `family_members` allowlist — and every policy is `to authenticated`, so the anon key reads **zero** rows directly. Verified against a scratch Postgres running the full migration chain: as `anon`, `select * from guests` is refused outright.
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
| `20260911_events_auth_permissions.sql` | 2026-09-06 |
| `20260912_tighten_function_grants.sql` | 2026-09-06 |

`20260908_event_media.sql` stands alone: it repeats everything 20260907 adds, so running just that one file brings the project fully up to date either way — which is what happened here, so 20260907 was never needed separately. It also adds `hero_image_url`, and creates a `timeline_events` row for any slug a guest is invited to that has no event behind it — that mismatch is what leaves an invitation showing no ceremonies.

`001_room_capacity.sql` lives one directory up (`supabase/`) rather than in `migrations/`, and had never been applied — which silently broke assigning a party to a room slot, because the app writes `room_assignments.headcount` and `room_bookings.room_capacity` and neither column existed.

The guest page no longer depends on it to show something: if `rsvp_events` is missing or returns nothing, the RSVP page falls back to the slugs on the guest's own row and still lists every ceremony they're invited to, minus the venue detail.

`20260909_guest_room_view.sql` adds `rsvp_room(token)`, the third guest-safe read. Once a party is assigned to a room in the Rooms tab, everyone in that party sees the hotel, room number and check-in/out dates on their own RSVP link. It deliberately returns no cost, no internal notes, and none of the other occupants' names.

`20260910_message_templates.sql` moves the invite wording out of the code. `message_templates` holds as many versions as you like; a partial unique index (`is_active` where `is_active`) means the database itself allows only one active row, and `set_active_message_template(id)` switches it in one call. Manage them under **Profile → Invite messages**. Templates substitute `{{name}}`, `{{rsvp_link}}` and `{{video}}`; a line containing only `{{video}}` is dropped when the template has no video. With no templates at all the app falls back to the wording it always used, so this is safe to ship ahead of the migration.

**On sending a video:** a WhatsApp click-to-chat link (`wa.me/…?text=`) can only carry text — there is no parameter that attaches a file, and no amount of code changes that. So `{{video}}` puts a *link* in the message, which WhatsApp renders as a preview card. For a real attachment the Guests row menu offers **Send with video** on phones, which hands the actual file to the OS share sheet; that path needs a direct, CORS-readable file URL (a public Supabase Storage `.mp4`, say — a YouTube or Drive page can't be fetched), and it can't pre-address the guest the way the text link does.

`20260911_events_auth_permissions.sql` is the one behind the section above, and it is the only migration so far that **must** be applied before deploying the matching code — the app reads `events`, `event_members` and `my_events()` immediately after sign-in.

What it does, in order: creates `events` / `event_members` / `event_invitations`; adds the tenant column to every data table; moves the wedding already in the project into an event called *Dutta Wedding*, owned by the earliest `family_members` account that has signed in, with every other allowlisted account joining as an admin, so nobody loses access on the day it runs; makes the tenant columns `NOT NULL`; replaces every `is_family_member()` policy with the four per-role policies; and rescopes `rsvp_events()` and `rsvp_room()` so a guest link only ever reaches its own wedding's ceremonies and rooms.

It stops with a clear error rather than doing half the job in two cases: if there is wedding data but no accounts at all (nothing could own it), and — as before — anywhere a statement fails, because the whole file is one transaction.

`20260912_tighten_function_grants.sql` is the follow-up the database linter asked for. Supabase publishes every function in `public` as a REST endpoint and Postgres grants EXECUTE to PUBLIC by default, so the helpers 20260911 added were reachable with the anon key that ships in the browser. Nothing was actually *reachable through* them — each either returns the caller's own role (null when signed out) or checks `auth.uid()` and refuses — but an endpoint that exists only to say no is still an endpoint. It also takes the two trigger functions out of the API entirely, and `is_family_member()`, which no policy calls any more.

One trap worth knowing if you write a revoke of your own: Supabase's default privileges grant EXECUTE to `anon` **by name** as well as to PUBLIC, so `revoke ... from public` on its own changes nothing an anon caller can do. It has to be `from public, anon`. The `rsvp_*` four keep their anon grant on purpose — a signed-out caller holding a token is the entire guest portal.

Two things worth knowing afterwards:

- **Guest ids are now generated.** They used to be counted off whatever the browser had loaded (`g001`, `g002`), which two events would both collide on. New rows get a uuid, existing rows keep the id they have, and nothing in the app displays one.
- **Ceremony slugs are still globally unique**, because `timeline_events.event_id` is the primary key and `guests.events_invited` stores it directly. Two weddings therefore cannot both own `sangeet`; when a slug is taken the Events tab saves the next free suffix (`sangeet-2`) and says so. Changing this properly means a composite key and a rewrite of `events_invited`, which is not worth it for the number of weddings this project will ever hold.

## Deploying

This repo is connected to GitHub (`SubhadipGitHub/Wedding-Command-Center`) and linked to the Vercel project **`wedding-command-center`** (team `subhadipgithubs-projects`). Pushing to `main` builds and deploys production automatically — no manual deploy step:

```
git push origin main
```

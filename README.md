# Wedding Command Deck

Multi-user Rooms / Guests / Vendors / Overview / Calendar tracker for a multi-day wedding, built for and first used at the author's own wedding in December 2026. Next.js 16 (App Router) + Supabase (Postgres + Auth), deployed to Vercel.

The source of truth is the GitHub repo `SubhadipGitHub/Wedding-Command-Center`, which Vercel builds from on every push to `main`.

## Live app

https://wedding-command-center-orcin.vercel.app

(The `*-subhadipgithubs-projects.vercel.app` alias sits behind Vercel deployment protection and 302s for anyone not signed in to the team, so guest RSVP links must use the `-orcin` domain above.)

## Stack

- Next.js 16.3.4, App Router, single client component (`app/page.tsx`)
- Supabase Postgres + Auth — Google sign-in or email + password. Row Level Security is keyed on event membership (see "Events, sharing and permissions")
- lucide-react icons, self-hosted Fraunces + Inter fonts, CSS-custom-property design tokens in `app/globals.css` (see "Theme and colour")
- Deployed on Vercel, team `subhadipgithubs-projects`, project `wedding-command-deck`

## Local development

```
npm install
npm run dev
```

`.env.local` already has the Supabase project URL and *publishable* (anon) key — safe to keep in this file since real access control is enforced server-side by Postgres RLS, not by keeping this key secret.

One optional variable is worth setting on the deployment: `NEXT_PUBLIC_SITE_URL=https://your-domain` makes every link the app hands out — a guest's RSVP link, a driver's console link — point at the real site rather than at whatever origin the deck happens to be open on. Without it a link copied from localhost or a Vercel preview URL is one the recipient cannot open.

Sign-in offers two routes, both landing on the same Supabase session: **Google** and **email + password**. What an account can see is decided by which events it is a member of, not by an allowlist.

There is deliberately no sign-up form and no emailed sign-in link. **Google is how an account gets made** — it creates one on first use — and an event arrives by being shared to the address behind it. Supabase keys the account on that address either way, so which route someone took stops mattering the moment they are in. Anyone who already has a password keeps using it, and "Forgot your password?" is how they set a new one.

Google sign-in needs the provider switched on once per Supabase project: Dashboard → Authentication → Providers → Google, with the client id/secret from the Google Cloud console and this app's origins in the redirect allowlist. Until that is done the button reports it isn't enabled and email + password still works — but with no sign-up form, an account can only be made through Google, so this is not optional on a fresh project.

### Password strength

`lib/passwordPolicy.ts` is the single definition of "strong enough" — at least 8 characters, with a lowercase letter, an uppercase letter, a number and a symbol. `app/PasswordField.tsx` shows it as a live checklist wherever a password is set (the reset-password page, Profile → Password) and the form's submit button stays disabled until every rule is met. Signing in is not the moment to grade an existing password, so the checklist stays off there.

**Supabase is the one that actually decides.** These checks exist so someone finds out while typing instead of after a round trip, and so the message names the rule they missed. Keep them in step with Dashboard → Authentication → Providers → Email, which is where the minimum length and required character classes are really enforced; being stricter in the app than on the server is safe, being looser just means the server rejects something the app let through, which is handled.

Two things the server tells us that the app surfaces:

- **Rejecting a new password.** `signUp` and `updateUser` raise an `AuthWeakPasswordError` carrying `reasons` (`length`, `characters`, `pwned`). `describeWeakPassword()` turns those into a sentence. The error is recognised by duck-typing on `name`/`reasons` rather than by importing from `@supabase/auth-js`, which is a transitive dependency this app doesn't declare.
- **An existing password that has since become too weak.** `signInWithPassword` *succeeds* and reports it as `data.weakPassword` alongside the session — it does not refuse. The sign-in screen is about to unmount at that point, so the reasons go into `sessionStorage` and the app raises a dismissible banner on the next screen, pointing at Profile → Password. Signing in is never blocked on this.

**Leaked-password protection (HaveIBeenPwned) is a Pro-plan feature** and this project's organization is on the free plan, so it cannot be enabled and the database linter will keep reporting it. The `pwned` reason is handled in the code regardless, so it does the right thing if the project is ever upgraded. Minimum length and required character classes are available on free and are worth setting.

## Structure

- `app/page.tsx` — the signed-in application (Overview, Calendar, Rooms, Events, Guests, Vendors, Sharing, Profile)
- `app/AuthScreen.tsx` — the sign-in screen: Google, email + password, password reset (see "The sign-in screen")
- `app/PasswordField.tsx` — password input with a live rule checklist and a show/hide toggle
- `app/ThemeToggle.tsx` — light / match-device / dark, on every screen
- `app/CollapsibleSection.tsx` — a foldable block, open on desktop and folded on phones
- `app/reset-password/page.tsx` — where the "set a new password" email lands
- `app/EventPicker.tsx` — choose which event to open, or start a new one
- `app/MembersPanel.tsx` — the Sharing tab: who can reach this event and what they may do
- `app/arrivals/[token]/` — a hotel's own live arrivals list (no sign-in; see "Hotel arrivals")
- `app/rsvp/[token]/` — the public, per-guest RSVP form (no sign-in; see "Guest RSVP portal" below)
- `app/drive/[token]/` — the public driver console: trips, history and profile (no sign-in, PIN-gated; see "Transport" below)
- `app/components/CommandPalette.tsx` — "Jump to…" (⌘K): every tab, guest and vendor behind one box (see "On a phone, a tablet and a laptop")
- `app/components/OverviewTab.tsx` — the Overview tab: its KPI groups, the suggestions card, demand vs supply, the ceremony breakdown and the reply-rate chart (see "The Overview")
- `app/components/TransportTab.tsx` — the Transport tab: live map, dispatch queue, rides, drivers, fleet, shifts, places
- `app/components/LiveMap.tsx` — the Leaflet map, imported with `ssr: false` because Leaflet reaches for `window`
- `app/components/Notifications.tsx` — the bell, its feed and the change-watcher behind it, shared by all three surfaces (see "Notifications and sound")
- `app/components/useDeckAlerts.ts` — the deck's own two small polls (rides, RSVPs) that feed that bell from wherever the family happens to be
- `app/components/DriverPhoto.tsx` — the driver's face, in the three places it appears; falls back to their initials on the brand gradient
- `app/components/BulkUploadModal.tsx` — the two-step CSV dialog behind Guests → Actions → Bulk upload and the same on Vendors: download the template, drop the filled-in file back, review row by row, then write (see "Bulk upload")
- `app/components/ContactImportModal.tsx` — Guests → Actions → Import from phone: reads a phone's `.vcf` export in the browser and links each contact to a guest or adds them as a new one (see "Importing contacts from a phone")
- `app/components/ArrivalsPanel.tsx` — Rooms → Arrivals by hotel: each hotel's count, whether it has seen the latest list, and its link (see "Hotel arrivals")
- `app/components/ReminderQueue.tsx` — Guests → Actions → Chase replies: everyone awaiting a reply, sorted into who can be reminded now and who can't, one WhatsApp Send each (see "Chasing replies")
- `app/components/EventDetailsDialog.tsx`, `lib/eventDetails.ts` — Events → a ceremony's **Send**: its invited guests, one WhatsApp Send each with the date, time, venue and map link written out (see "Sending a ceremony's details")
- `app/components/EventDetailsTemplateCard.tsx` — Invitation → Messages → Event details message: the family's own wording for that message, with a live preview
- `app/components/ExpensesPanel.tsx`, `FilesPanel.tsx`, `AttachmentsPanel.tsx`, `AttachmentPreview.tsx`: Vendors → Miscellaneous expenses and All files, a record's files with drag-and-drop upload, and the in-app preview (photos, PDF, Excel via SheetJS loaded on demand, CSV). See "Expenses and files"
- `app/components/BookingVariations.tsx`: the booking form's per-night rooms and per-room sizes
- `app/components/TasksTab.tsx`, `MyDay.tsx`, `RitualWizard.tsx`: the Tasks tab, the role-aware *Your day* panel on the Overview, and *Set up rituals* (with the shared `TraditionPicker`). See "Rituals, tasks and automation"
- `app/admin/templates/page.tsx`: `/admin/templates`, where an app administrator edits the ritual and task starter packs
- `app/components/NotificationPrefs.tsx`, `Onboarding.tsx`: Profile → Notifications, and the first-run guidance (Getting started, role welcome, tab tips, What's new)
- `lib/offlineStore.ts`, `lib/outbox.ts`, `app/components/useSync.ts`: the saved copy of a wedding for opening offline, the queue of edits made offline, and sending them when the network is back (see "Working without signal")
- `lib/tasks.ts`: due dates read in IST, whose task it is (`isMine`, `canTick`), ordering, grouping by ritual, and the *Set up rituals* preview (`planRituals`)
- `lib/attachments.ts`: what can be attached, uploading (photos downscaled on the device first), signed links, deleting
- `app/components/ui.tsx` — the modals, pagers, search boxes and dropdowns shared across tabs. `DropdownMenu` renders its panel through a portal on `<body>`, positioned `fixed` from the trigger's rect: every long table here sits in a `.scroll-x` wrapper, and `overflow-x: auto` makes the browser compute `overflow-y` to `auto` as well, so an absolutely-positioned menu on the last row was clipped at the container's edge — a `z-index` can't escape an overflow ancestor. It flips above the trigger when there's no room below and clamps to the viewport.
- `app/layout.tsx` — root layout, font loading
- `app/globals.css` — design tokens, animations, layout shell
- `lib/supabaseClient.ts` — Supabase client setup
- `lib/types.ts` — the row shapes the deck loads (`Guest`, `Vendor`, `RoomBooking`, `Assignment`, `TimelineEvent`, …) and the vocabularies that come with them, so the counting modules and the components can share them without importing a component
- `lib/guests.ts` — **one** definition of how guests, beds, rooms and plates are counted: `computeGuestTotals` behind every tile on both the Guests tab and the Overview, `makeRoomPlacement` behind every "does this person have a bed" question, plus `pickRoomCapacity` and `roomsFor`
- `lib/rooms.ts` — who is in which room on which night (`buildOccupancy`), how many beds an occupant already has on a night anywhere (`placedOnNight`), and where someone new goes (`planPlacement`) — see "Rooms by night"
- `app/components/RoomBoard.tsx` — the room map (all nights or one night), shared by the Rooms tab and the Calendar's night view, and `RoomDialog`, where a room is filled
- `app/components/RoomTimeline.tsx` — free rooms (or beds) night by night: one bar per booking, plus a free-total row. Full size on Rooms → Timeline, compact above Vendors → Accommodation bookings
- `app/components/HotelMap.tsx` — Rooms → Map: hotel pins coloured by free rooms on the night picked, Transport venues alongside, and pinning a hotel by Transport stop, Google Maps link or click
- `lib/insights.ts` — the Overview's standing checks (`buildInsights`), the readiness score derived from them, the per-ceremony breakdown, the reply-rate projection and the per-unit money figures. Pure functions: no React, no network, no writes
- `lib/dates.ts` — ISO date arithmetic on `YYYY-MM-DD` strings, in UTC so a stay never shifts a night because the laptop is in another zone. `dateRangeISO` caps at 60 days on purpose: it feeds the Calendar grid, and a booking typed in with the wrong year would otherwise draw thousands of columns
- `lib/vendors.ts` — the vendor category labels and their icons, shared by the vendors table, the vendor form and the Overview's payments breakdown
- `lib/vcard.ts` — the `.vcf` reader: unfolds lines, decodes quoted-printable, and throws photo data away as it reads rather than after
- `lib/contactMatch.ts` — scores a contact's name against the guest list, and turns the reader's per-contact decisions into the same import plan a CSV produces
- `lib/arrivals.ts` — the arrivals list's shapes, grouping by arrival day, the meal tally, and "has the hotel seen this version"
- `lib/reminders.ts` — who is due a reminder (pending, under two, rested three days), the "reminded once, 4 days ago" line, and the reminder's wording
- `lib/eventAccess.ts` — the role vocabulary and the capability checks the UI uses
- `lib/passwordPolicy.ts` — the password rules, and the mapping from Supabase's weak-password reasons to something readable
- `lib/theme.ts` — the theme choice, its storage, and the pre-paint script that stops a flash
- `lib/sticky.ts` — `useStickyState`: the tab you were on, kept in `localStorage` and restored after a reload
- `lib/notify.ts` — the chime (synthesised, no audio file), the sound and pop-up preferences, and the browser-notification bridge
- `lib/photo.ts` — downscales a camera capture to a 320px square `data:` URL on the device, for the driver's photo
- `lib/ui.ts` — the inline styles shared between `page.tsx` and the components above
- `lib/format.ts` — currency, payment-status and row-filtering helpers, shared with the Transport tab, plus the meal-preference vocabulary (`PLATE_OPTIONS`) and the normalizer the plate tiles count through, shared with the guest RSVP page
- `lib/csv.ts` — CSV in and out with no dependency: the escaping every Export button uses, and an RFC 4180 reader that copes with quoted commas, embedded newlines, a BOM and semicolon- or tab-separated files
- `lib/bulkImport.ts` — what each template column means and what it accepts, plus the planner that turns a parsed file into the list of inserts and updates the dialog previews
- `lib/transport.ts` — the transport types, status labels, the Google Maps deep link and the Kolkata time helpers (`istLocalToIso` converts a `datetime-local` value without going through the browser's own zone)
- `lib/geo.ts` — Haversine distance, geofence check and marker interpolation

## Working on this with Claude Code

`.claude/agents/` holds four project subagents, and `.claude/skills/` holds the skills they lean on. The subagents and six of the skills are written for this codebase. The `vercel-*`, `web-design-guidelines` and `writing-guidelines` skills are vendored from vercel-labs/agent-skills.

| Agent | Owns | Preloaded skills |
| --- | --- | --- |
| `solution-architect` | Designing a change before it is built: schema, RLS, which surface, build order. Read-only; never edits files | `feature-blueprint`, `public-link-audit` |
| `backend-developer` | Migrations, policies, token-gated functions, `lib/` logic, `/api/push` | `supabase-migration`, `public-link-audit`, `ship-check` |
| `frontend-developer` | The deck, the invitation and the driver console: components, layout, dark mode, accessibility, performance | `deck-ui-conventions`, `vercel-react-best-practices`, `vercel-composition-patterns`, `web-design-guidelines`, `ship-check` |
| `marketing` | Guest-facing wording, invite templates, link previews, showcase material. Drafts only; never sends | `invitation-voice`, `writing-guidelines` |

The project skills:

- `feature-blueprint`: the design template, from problem to build order to docs.
- `supabase-migration`: naming, idempotency, event-scoped RLS, function grants, and the Migrations ledger below.
- `public-link-audit`: what the anon key can reach, and what each guest or driver function may return.
- `deck-ui-conventions`: tokens, shared components, the 860px layout, and states.
- `invitation-voice`: tone and channel limits for anything a guest reads.
- `ship-check`: the pre-PR gate (freshness, `tsc`, build, diff sweeps, a look in the browser, docs).

Three rules are built into all of them. Check the branch isn't behind `origin/main` before touching the schema. Never apply a migration to the live project without an explicit go-ahead. Never send a message on the family's behalf.

## Data model (Supabase)

- `hotels`, `room_bookings` (one row per accommodation booking, date-range based), `room_assignments` (guest ↔ booking, whole-stay or per-night), `guests`, `vendors`, `timeline_events`
- `timeline_events` is one row per ceremony, keyed by the same slug stored in `guests.events_invited`. Alongside the venue/date/dress-code detail it carries `hero_image_url` — a link to a hosted photo that becomes the banner for that ceremony on the guest's RSVP page. Leave it blank and the page draws its own illustration for the ceremony instead.
- A `room_assignments` row puts one occupant in one numbered room (`slot_number`) of a booking, for the whole stay (`assignment_date` null) or one night. The occupant is a **party** (`party_id`, with `headcount` beds), a **guest** on their own (`guest_id`), or a hold for the **bride or groom** (`reserved_for`, one bed). Several rows may share a room on the same night as long as their beds fit `room_capacity` — see "Rooms by night". `guests.party_id` is what ties a person to their party's rooms. (An older per-guest path sets `room_assignments.guest_id` with no room number; it is still honoured.) `hotels.location` is free text — either an address or a pasted map link — and both the admin and the guest page turn it into a Maps URL at render time. `hotels.lat`/`lng` (both or neither) are where its pin goes on Rooms → Map; they are set by hand, never geocoded.
- Transport adds `authorized_locations` (geofenced pickup/drop-off points), `fleet_vehicles` (a hired car and what it costs), `drivers` (including `photo_url`, the driver's own photograph — see "The driver's photo"), `driver_shifts` (one driver's hours on one day), `driver_locations` (one row per driver, upserted), `driver_sessions`, `rides`, `ride_guests` (a guest on a ride, and their PIN) and `ride_route_points` (the breadcrumb trail). All nine carry `event_id` and sit behind the same per-role policies as everything else. `events` also carries `transport_window_start` / `transport_window_end` / `transport_buffer_days`, which decide the dates a guest may book within.
- `events.details_message` and `events.details_item` (migration 20261023) hold the family's own wording for the "where and when" WhatsApp message; null means the built-in wording (see "Sending a ceremony's details")
- `events.declined_note_enabled` and `events.declined_note` (migration 20261024) are the line a guest who declined sees on the locked invitation; null wording means the built-in line. `rsvp_invitation` returns them only to that guest
- Catering (migration 20261031): `catering_meals` (one meal at one ceremony, keyed to `timeline_events.event_id`, with its caterer and the guaranteed and served plates by line), `catering_menu_items` (its dishes), and `catering_rates` (how the caterer prices it, money). The saved recap is `event_recaps` (figures and notes) and `event_recap_money` (its money half). See "Catering and the recap"
- `room_blocks_archived_20260901` is a leftover archive table from an earlier per-date booking model — safe to drop once the range-booking model has been in use a while

## The Overview

The tab the deck opens on. Everything here is derived from rows already loaded — it
makes no query of its own and writes nothing — and it answers two questions: where the
wedding actually stands, and what to go and do about it.

### Four bands, and they match the Guests tab

Invitations, accommodation, money, readiness. The first two are the **same tiles as the
Guests tab**, in the same order, reading the same numbers, because they now come from the
same function (`computeGuestTotals` in `lib/guests.ts`).

They used to disagree. The Overview counted guest *rows* with its own inline filter while
the Guests tab counted people and rounded each party up to whole rooms — so a family of
five read as `1` on one tab and `5 people / 2 rooms` on the other, and there was no way to
tell which was wrong without reading the source. One function, called once per scope, is
the fix.

The one deliberate difference: the Overview is **not** scoped by the Guests tab's ceremony
chips. It is the whole-wedding view, and a ceremony picked on another tab must not quietly
shrink it. The per-ceremony split is its own table further down.

Every tile is a way into the list it counts — clicking one opens the tab that owns it with
the matching filter already on, the same `GuestFocus` the Guests tiles use. A number that
can't hand you its rows is a number you have to re-derive by hand.

### What needs you

The deck already tells you about things that *arrive* — an RSVP lands, a guest books a cab
(see "Notifications and sound"). This is the other half: what is quietly true and stays
true. Five confirmed guests with no bed, a ceremony with no venue, twelve invitations
nobody ever sent. None of those fire an event; they just sit there until somebody clicks
through six tabs and notices.

Each check is a plain function of the rows (`buildInsights`), and each carries the action
that answers it. Nothing here writes — the button navigates, and the fix happens in the tab
that owns it, against its own load. Worst first, sorted by severity then weight then id, so
the list is stable across polls rather than reshuffling under the cursor.

### The readiness score

"Plan complete" is the same check set weighed up, not a second calculation — so the number
on the tile and the list underneath it cannot contradict each other. Weighted, so a night
short of rooms moves it more than a missing start time.

Two things are deliberately left out of it:

- **Checks that can't be judged yet.** "A vendor has no cost" is not a failure when no
  vendor has been entered. Without this an untouched event reads 0%, which says nothing.
- **Checks that are live state rather than plan completeness** (`scored: false`). A driver
  waiting to be unlocked needs answering *now*, but it is not the plan being incomplete —
  counting it made an event with nothing in it but one stuck cab read "0% complete".

With nothing applicable the tile reads `—`, "not enough set up to judge", rather than a
number that would be read as bad news.

### Demand vs supply, by night

Supply is rooms, so demand has to be rooms too. This column used to subtract *parties* from
rooms and call the difference a gap — which read "+1 spare" on a night with four rooms and
three parties of five, a night that is actually two rooms short. Demand is now whole rooms,
each party rounded up on its own at the capacity every other room count uses. The parties
and people columns stay alongside for context.

### Ceremony by ceremony

One row per ceremony, in people. Confirmed, awaiting, not sent and declined add up to that
ceremony's invited — the "not sent" column exists because without it the row visibly falls
short of its own total and the reader is left to guess why. The column *down* the page is
not a slice of the guest list and won't total it: a guest invited to three ceremonies counts
in all three, which is the point. Clicking a ceremony opens the Guests tab counting only
that one.

### How fast replies are coming in

Every reply since the first, added up, with the trailing-fortnight rate carried on to the
first ceremony. The projection is the **same line, dashed** rather than a second colour:
one series continued under an assumption is what it actually is, and checked against the
palette, a muted grey beside the brand red is indistinguishable to a deuteranope in dark
mode anyway.

It refuses to project on thin data. Fewer than three days with a reply on them is not a
trend, it is three points, so that case says so and draws nothing — a confident line
through four points is worse than no line, because somebody would plan against it.

Gridlines are round (`niceTicks`: steps from the 1/2/5 family, no 2.5, because every scale
here counts whole people), only the endpoints are labelled, the hovered day's figures print
as text under the chart rather than in a floating box so a keyboard reaches them too, and
*Show the numbers* gives the whole series as a table.

### Transport

Four tiles from the rides `useDeckAlerts` is already polling — no second query and no extra
poll. `null` there is not "no rides": it is a project without the transport migrations, or a
viewer who cannot read them, and the band renders nothing at all in that case. An empty
array means transport is set up and nothing is booked, which is a row of zeros and true.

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

### The deck's own palette

The organisers' deck is a working dashboard, not an invitation, so it has a palette of its own, set out
in the same three layers but keyed on `:root:has(.deck-scope)`. The surfaces are neutral charcoal in dark
and neutral paper in light. Saffron gold is the one accent, used for the primary action, the selected
state and focus, and the maroon stays for the brand mark and for danger. The guest invitation, the driver
console, the arrivals board and the help pages keep the warm palette above, untouched.

- **Why `:has()` and not a class on a wrapper:** the deck portals things onto `<body>` (dropdown menus,
  the notification panel, toasts), and those have to pick up the same tokens. The class `deck-scope` sits
  on `.app-shell`, the sign-in screen and the event picker.
- **Gold takes dark text.** In the deck, `--color-on-primary` is ink rather than white. Every fill that
  carries it is `--gradient-primary`, so the pair flips together and nothing needed changing per
  component. Text on the hero gradient, which stays dark, uses `--color-on-hero`, as do an avatar's
  initials.
- **The rest is tokens too.** The shape of a button (`--radius-control`, a pill in the deck) and the
  secondary button's colours (`--ghost-*`, a neutral chip in the deck and the brand outline elsewhere)
  are tokens, so `lib/ui.ts` serves every surface unchanged.
- **Fonts:** Inter carries the deck's headings (`--font-heading`). Fraunces is kept for the page title and
  the wordmark (`--font-display`).

### Choosing a theme

`ThemeToggle` is a three-way control — light / match my device / dark — in the sign-in card, the RSVP banner, the reset-password card and the deck's sidebar (folded to one cycling button on the icon rail, and in the phone's More sheet). "Match my device" is the default and stores nothing; an explicit choice goes to `localStorage` under `wcd.theme`, per browser rather than per account, since a guest opening an RSVP link has no account.

`THEME_INIT_SCRIPT` (in `lib/theme.ts`) is inlined into `<head>` by the root layout and runs before the first paint, so someone who chose dark never sees a white flash. It is wrapped in a total try/catch — a throw there would block the page — and failing just falls back to following the device.

### Collapsible sections

`app/CollapsibleSection.tsx` wraps `<details>`/`<summary>`, so keyboard and screen-reader behaviour come for free and the content is in the HTML before hydration. The default differs by screen: **open on desktop, folded below 860px**, decided once on mount and then left to the reader — reopening on resize would fight whatever they had just chosen.

## On a phone, a tablet and a laptop

The deck's shell has three shapes, chosen by width. It is one `<aside class="app-rail">` restyled in
`app/globals.css`, plus a tab bar that only a phone sees:

| Width | The tabs live in | Notes |
|---|---|---|
| ≥1280px | A floating sidebar with labels: seven items (Overview, Rooms, Invitation, Guests, Vendors, Transport, Sharing), with Help, the account and Sign out at its foot | It folds to the icon rail with the button at its foot, remembered per account (`wcd.rail.<user>`). |
| 641–1279px | The 76px icon rail, always | With a mouse, every icon has a tooltip on hover and on keyboard focus, and the labels stay in the DOM, visually hidden, so a screen reader still reads them. On a touch screen (an iPad, an Android tablet), where a hover never happens, each icon carries its label underneath instead. The theme control folds to one button that cycles light → device → dark. |
| ≤640px | A tab bar along the bottom | Overview, Guests, Rooms and Transport, within thumb reach, plus **More**: a bottom sheet with Invitation, Vendors, Sharing and Help, and the theme control. Profile is the avatar in the top bar. The bar floats clear of the home indicator (`env(safe-area-inset-bottom)`). |

The rail decides how to lay itself out from its *own* width, via a container query, rather than through
a second copy of every rule under both the class and the media query. Below 120px wide, it is a rail.

**The top bar.** Above 640px it carries chips for the numbers people open the deck to check: invited,
attending, awaiting reply, rooms (and how many are empty), and the balance due. Each chip is a way into
the tab that counts it. They are whole-wedding numbers (`guestTotalsAll`), so a ceremony picked on the
Guests tab never shrinks them. After the chips come **Jump to…**, the bell and the account. On a phone the
chips give way to the event switcher.

**Jump to… (⌘K / Ctrl+K).** The hint in the top bar says ⌘K on Apple devices and Ctrl K elsewhere. `app/components/CommandPalette.tsx` lists every tab, guest and vendor. Picking
a guest clears the Guests tab's ceremony scope and focus filter, which could hide them, then searches for
them by name. It only moves you, never changes anything, so it needs no permission check of its own.

**Grouped tabs.** The sidebar lists `NAV_GROUPS`, not tabs. Rooms holds the room map and the Calendar; Invitation holds Events, the invitation page and Messages (the WhatsApp invite wording, which used to sit on Profile). A group lands on its first tab and shows the others as a sub-tab row under the title. The tab keys themselves (`TAB_META`) are unchanged, so `?tab=calendar`, a stored tab and an Overview insight's button still land where they did.

**The page heading** is a plain title, in Fraunces, with the event, its date and the countdown under it.
There is no gradient band: the colour is saved for the one action on the screen that matters.

**Sign out is not on a phone's screens.** It lives at the top of the **Profile** tab, beside the account it
signs out of, rather than one mis-tap from the event switcher. On a tablet and a laptop it stays at the
foot of the rail, where there is room for it.

**Touch.** On a coarse pointer, fields are 16px text. Anything smaller makes iOS zoom in on focus and stay
zoomed, which on these forms leaves half the deck off-screen. Fields and the rail's targets are at least
44px, and so are menu rows. Icon-only buttons are at least 40px wide as well as tall, and a destructive
menu item is always set apart from the one above it. A dialog on a phone docks as a bottom sheet with a
grab bar, sized to `92dvh`.

**Back closes a dialog.** An open `Modal` owns a history entry (same URL, `{ wcdModal: id }`), so
Android's Back gesture, or the browser's Back, closes the sheet instead of changing the tab underneath.
A dialog closed any other way steps back over its own entry. A tab picked from inside a dialog (the
More sheet, Jump to…) replaces that entry, so one Back returns to the tab before. While a step back is
in flight, a dialog opening in its place waits for it (the guest sheet's Edit), so the pending Back
can't close it.

**Menus work from the keyboard.** Opening a `DropdownMenu` focuses its first item; ↑ ↓ Home End move,
and Escape, Tab or picking an item closes it and returns focus to the trigger.

### The About panel, and prose behind an (i)

Explanations used to sit on the page: a line under every title, a caveat beside every row of tiles, and
three or four lines under every table or map heading. On a 1080p laptop that pushed the Guests table and
the Transport map below the fold. Now:

- **About** (top right of every page) opens `app/components/AboutPanel.tsx`: a side panel on a laptop and
  the usual bottom sheet on a phone. It is the shared `Modal` with `side`, so Escape, the focus trap and
  focus returning to the button come with it. It starts with the tab's `help` line from `TAB_META`, then
  that tab's sections from `app/components/aboutContent.ts`: what each number counts and how, the map
  legend, the common jobs. The wording there is the wording the tiles' tooltips and notes use; when
  you change how a figure is counted, change it in both places.
- **Section help** (`SectionHeader`'s `help`) and **KPI group notes** fold behind a small **(i)** beside
  their heading at every width, not only on a phone. Nothing was removed: the same words are one tap away.

640px is still the phone breakpoint for everything that shortens, including `.phone-only` below.

### Related numbers share one card (`KpiGroup`)

A row of separate tiles under a caption is now one card per group: a header (icon, title, the (i) note
and an optional switch such as Beds/Rooms), then the numbers side by side, split by hairlines. Guests'
Invitations, Accommodation and Plates, Overview's five groups, the Rooms tab and Transport's
*Right now* all use it. Wrap ordinary `Tile`s in `<KpiGroup>`. Inside one, a `Tile` draws as a segment
through context, and a tile with `onClick` is still a filter (`aria-pressed`). `<KpiGroups>` lays groups
out one per row, or two per row once each has about 660px. The segment columns follow the card's own
width through a container query (all on one row; rows of three below 720px; rows of two or three below
440px), so a group in the two-up grid and one full width on a tablet wrap at the same card width.

### Tables with a fixed box and columns you can drag

Every list table in the deck is a `DataTable` (`app/components/ui.tsx`): Guests, Vendors,
Accommodation bookings, Hotels, the Rooms list view, Events, Sharing's members, and on Transport, Rides,
Drivers, Fleet, the Roster and Places. Each sits in a `.table-box`. Its height is capped against the
viewport, it scrolls both ways inside itself, and the page no longer grows with the row count. The header
row stays put, and so do the checkbox and name columns. Each table declares its columns once as a
`ColumnSpec[]` (`GUEST_COLUMNS`, `RIDE_COLUMNS`, …; the Roster's are one per day), and the `<colgroup>`,
the header and every full-width row's `colSpan` are built from that one list. A row is at most two lines:
the value, and one `.cell-sub` line under it. Anything more, such as a ride's decline history or a
vendor's full payment breakdown, is in the cell's tooltip. The summary tables on Overview stay as they
are: they are a handful of rows to read, not a list to work through. A cell that does not fit is cut
off with an ellipsis, and its full text is in the cell's tooltip.

A table whose last column is a narrow ⋮ menu (Guests, Vendors, Rides, Drivers, Expenses, Files) pins
that column to the right edge too, so a row's actions are in reach without swiping across the table on
a phone. Wider action columns (buttons rather than a menu) stay in the flow.

**A guest's name opens their sheet** (`guestMenuItems` in `app/page.tsx`): everything the row holds,
including what only fit in a tooltip (their RSVP message, stated dates, reminders, per-ceremony counts,
every room), with the same actions as the row's ⋮, as large buttons. On a touch screen, where a
tooltip never shows, this is how that information is reached.

**So does a vendor's, and a ride's** (`RecordSheet` in `app/components/ui.tsx`; tap the vendor's name, or
the ride's time). The vendor's shows contact, money in full (including when it comes from its cars),
files and linked bookings; the ride's the whole status story, including every driver who turned it down
or handed it back. Each offers the same actions as its row's ⋮ (`vendorMenuItems`, `rideMenuItems`).
A coordinator's sheets show no money and no actions.

**The Guests tiles fold** into one line (invited, confirmed, awaiting reply, need a bed; the last three
are still filters) on a phone and on any screen under 820px tall, so the list starts on the first
screen. *Show all numbers* and *Hide numbers* are remembered per person (`wcd.guests.tiles.<user>`).

Drag the right edge of a heading to resize that column. You can also focus the edge (it is a
`role="separator"`) and use ← → to nudge it, or Home or a double-click to reset it. Widths are kept per
browser in `deck.cols.<table>` by `lib/useColumnWidths.ts`. A stored width for a column that no longer
exists is ignored, and one under the column's floor is raised to it. The **Columns** button beside a table's search (`ColumnsMenu` in `app/components/ui.tsx`) lists every column that can be
hidden, plus *Show all columns* and *Reset column widths*, and says how many are hidden. Which columns are hidden is
**per person**: it is kept under `deck.cols.hidden.<userId>.<table>`, so two organisers sharing a laptop each keep
their own. A row's name, its checkbox and its actions can't be hidden. Hidden cells are skipped when the table
renders (`cols.show(key)`), not hidden with CSS, and full-width rows span `cols.visibleCount`. A coordinator's
money columns are forced off and not offered at all.

### Two spellings of the same thing

`.phone-only` / `.hide-phone` carry both, and hide one. The scope row above the guest tiles reads
*"Counting · every ceremony"* on a laptop and *"· All"* on a phone. Both spellings are in the DOM, so any
control that swaps its own text carries an `aria-label` saying the whole thing — otherwise a screen
reader reads out both halves. They are for a word or two; anything longer belongs behind an (i).

### A tile is an icon, a colour and a number

Two tiles fit across a phone, which leaves "Stay not answered" about as much width as it needs and no
more. So every `Tile` takes an `icon`, drawn on its tone's own wash — green for settled, amber for
wanting a chase, grey for nobody's problem yet, brand red for a plain count. The glyph is what separates
veg from non-veg before the label is read, and it is `aria-hidden`: the label already says it in words.
The same vocabulary runs across the Overview and the Guests tab, because they are counting the same
things.

## The sign-in screen

`app/AuthScreen.tsx` is the first thing anyone sees and the only page nobody has to be persuaded to look
at, so it is the one place that spends on atmosphere.

**The stage** is the deep end of the brand gradient under a dark scrim, with four blurred orbs drifting
across it on durations that share no common multiple — 23s, 26s, 31s, 37s — so they never fall into step
and the loop never announces itself. It is `filter: blur()` on a transform animation, which the
compositor handles on its own; nothing here reflows, and every orb is promoted up front so the first
frame doesn't judder. The scrim earns its place: the card's own panel is the same gradient family, and
without it the panel's bottom corner dissolves into the page and the card stops reading as an object
sitting on something.

**The card** is two panels — the form, and a gradient panel carrying the mark, what the deck is for, and
an inline SVG invitation with two rings and some confetti. The confetti twinkles on four different
durations, for the same reason the orbs drift on four.

**The form** arrives a row at a time, each one a beat behind the one above it, through a `--rise-delay`
custom property on a shared `.auth-rise` class. `backwards` on the animation keeps a row invisible during
its delay rather than flashing in and back out.

Below 860px the shell is one column and the gradient panel becomes a slim band above the form, with the
scene and the feature list dropped: decoration a phone scrolls past to reach the password field is
decoration that has stopped helping. Every animation here is off under `prefers-reduced-motion`.

### Field states

Four of them, as the design calls for: static, focused, successfully filled, and refused.

- **Focused** is the page's ordinary focus ring plus a brand-coloured border.
- **Successfully filled** turns the email field green the moment what is in it could be an address. It is
  a regex, not a verdict — the server is still the judge.
- **Refused** turns both fields red, and only once the server has actually said no. A half-typed password
  is not an error, and neither is a dropped connection: the red is reserved for
  `invalid login credentials`, and any edit to either field clears it.

The focus ring is tinted to match the field's state, because brand red over a green border reads as two
rings arguing. It stays an `outline` rather than a `box-shadow` — an outline is the only ring that
survives a forced-colours mode.

`PasswordField` takes an optional `className` for this screen. The deck's shared `input` style is applied
inline, and an inline style beats any rule a stylesheet can write, so the two have to be alternatives
rather than layers: pass the class and the component drops the inline look, leave it unset and every
other password field in the app is unchanged.

## Remembering where you were

Every surface here is a set of tabs over live data that people leave open: the deck on a laptop at the
venue, an invitation while a guest waits at arrivals, a console on a driver's dashboard. A reload used to
drop all three back on the first tab, which is worst exactly where it matters most — a driver whose phone
reloads mid-shift, or a guest who pulls to refresh while watching their cab.

`useStickyState` (in `lib/sticky.ts`) is `useState` that survives a reload. What it remembers, and under
which key:

| Surface | What | Key |
| --- | --- | --- |
| Deck | the sidebar tab (the Overview on a first visit, and on opening a wedding from the picker) | `wcd.tab.<account id>` |
| Deck | Rooms: floor-plan map vs. list (the night filter is not remembered) | `wcd.rooms.view.<account id>` |
| Deck | Transport: live / rides / drivers / fleet / shifts / places | `wcd.transport.sub.<event id>` |
| Invitation | Your details vs. Travel & cab | `wcd.rsvp.pane.<rsvp token>` |
| Driver console | Your trips vs. Profile | `wcd.driver.view.<driver token>` |

Per browser, like the theme, and for the same reason: a guest link and a driver link have no account to
hang a preference on, and "which tab am I on" is a property of the screen in your hand. The deck's own
two are keyed on the account rather than the event — the tabs are identical across events, and the
question is about the person.

Storage is read in an effect rather than in the initial state. These are client components but Next still
renders them on the server first, and reading `localStorage` during that render is a hydration mismatch —
the server cannot know what this browser remembers. So the first paint is the fallback and the remembered
value lands a frame later, before anything the reader can act on has finished loading. A stored value
that is no longer one of the choices (a tab renamed since) fails the caller's guard and falls back.

## Notifications and sound

Everything in this app already updates itself, and did so **silently**. The moment that actually
mattered — a guest booked a cab, your driver set off, you were given a trip, a driver is stuck at a
geofence waiting for someone to unlock it — went unnoticed until somebody happened to glance down.

Three levels, loudest last, each off unless the reader opts in:

1. **The bell**, with an unread count, in the deck hero, the invitation banner and the driver's header.
   Always on, costs nothing, and its list survives a reload.
2. **A chime.** On by default — it is the point of the feature — and switchable per browser from inside
   the bell's panel. Synthesised with the Web Audio API rather than shipped as a file: nothing to host,
   nothing to fetch on hotel wifi, and it works on a driver's phone with no signal. Browsers refuse to
   play audio until the page has been interacted with, so each surface unlocks the audio context on the
   first tap or key press.
3. **A real operating-system notification.** Strictly opt-in, and asked for only on the reader's own
   click — never on page load, which is the prompt everyone dismisses by reflex and can then never be
   shown again. Fired only when the tab is in the background; an alert about something already on screen
   is noise.

### What rings, and what deliberately doesn't

| Surface | Rings for |
| --- | --- |
| Deck | a cab booked or requested with nobody free, a request that ran out of time unserved, a driver asking for a geofence unlock, a trip a driver hasn't accepted, a cab cancelled, an RSVP reply |
| Invitation | your cab booked, a driver assigned or changed, they're on the way, the trip started, your cab cancelled by the family, a queued request we couldn't fill |
| Driver console | a trip assigned, one reminder if you haven't accepted it, a trip cancelled under you, an override approved or refused |

`EN_ROUTE`, `IN_PROGRESS` and `COMPLETED` on the deck are the system working — the map shows them, and a
chime for each would make the useful ones unhearable. A status the driver changed themselves is never
chimed back at them, and a guest cancelling their own cab is not announced to them as though the family
had done it (`TravelTab` tells the page it was their own hand).

A queued request that times out is a cancellation, but not the same one: *"We couldn't find you a car"*
rather than *"Your cab was cancelled"*, because nobody did it to them and they are the one who now has
to make other arrangements. Both the trigger and `describeRemoved` in `RsvpForm` branch on it — the
trigger on `cancelled_by = 'SYSTEM'` out of `PENDING_DISPATCH`, the page on the last status it saw.

### Why nothing replays on a reload

`useChangeAlerts` treats **the first list it sees as a baseline**: recorded, nothing announced. Without
that, a reload would replay every status a ride has ever been in, and the page already shows the current
state — an alert for it would be a lie about when it happened. Each notice also carries the identity of
*the thing that happened* rather than of the row (`ride:<id>:EN_ROUTE`, not `ride:<id>`), so a poll that
sees the same state twice rings once.

### Where the watching happens

On the deck, deliberately **not** in the Transport tab. That tab already polls everything on the list,
but only while it is open — and the whole reason to ring a bell is that somebody is looking at the guest
list instead. `useDeckAlerts` is a pair of tiny polls on the page shell: rides every 25 seconds (a driver
stuck at a geofence is a person standing still until the family answers), RSVPs every two minutes, four
or five columns each, no joins. Nothing it fetches is rendered, so it can never disagree with the tab.

The guest's rides moved up to `RsvpForm` for the same reason: alerts about a cab have to keep arriving
while the guest is reading the other pane, and `TravelTab` is unmounted then. `TravelTab` still owns the
pickup points, the booking window, the nearby-cars check and the map; it is handed the rides and asks the
page for a reload after it books or cancels. The Travel & cab tab also grows a live dot when a car is
actually moving, so that is visible from the details pane without opening it.

Feeds are scoped per reader — `wcd.notices.admin.<account>.<event>`, `wcd.notices.guest.<token>`,
`wcd.notices.driver.<token>` — so two weddings in one deck don't pool their alerts and two guests on the
same phone don't share a list.

## Installing it, and alerts when it is shut

Everything above works only while a tab is open, which is exactly backwards for the surface that
matters most: a driver's phone is in a pocket or on a dashboard with the screen off, and that is its
normal state rather than an edge case. Reaching it needs a real Web Push subscription — which needs a
service worker, which is also what makes the app installable.

### Three apps, three manifests

The deck, a driver's console and a guest's invitation share a domain and almost nothing else. A single
root manifest is the obvious thing to write and it is wrong here: `start_url` would have to be `/`, and
a driver who installed from their own console link would tap the icon and land on the family's sign-in
screen — the one page they can never get past.

So each surface declares its own manifest with its own `start_url`, `id` and `scope`: `app/manifest.ts`
for the deck, and a route handler per token for the other two (Next's manifest file convention is
root-only, and these have to carry a token). Every driver's link and every guest's link therefore
installs as its own app that opens where it should.

### Staying current while it is open

The deck loads an event when it opens, and then reloads it quietly — the tab stays as it is, with no
skeleton and no lost scroll — so a deck left open on a laptop or a phone doesn't drift from what the
rest of the family is doing:

- when it comes back into view (another app, another tab, a phone unlocked), if what it shows is over
  30 seconds old;
- every 3 minutes while it is on screen;
- as soon as the bell's RSVP poll (`useDeckAlerts`, every 2 minutes) sees a reply change;
- from the **Refresh** button beside the bell, which says when it last updated. It is also the only
  reload an installed iPhone app has.

It doesn't reload while offline, while edits wait in the outbox (a reload would hide them until they
sync), or while the first load or an event switch is under way. Each load is numbered, and only the
newest lands, so a refresh that started before a save or an event switch can't overwrite it. Rows
deleted but still inside their six-second Undo window stay out of a refresh. A refresh that fails
changes nothing on screen.

A save reloads the same quiet way, so the tab no longer blanks to a skeleton and loses your place after
every edit. If that reload fails, a toast says the save went through and points at Refresh, so nobody
adds the same thing twice. Only the first load, switching events and Retry after an error show the
skeleton.

### Working without signal (the deck only)

Hotel basements and venue dead zones are where wedding work happens, so the **family's deck** now works
offline. The driver console, guest invitations and hotel arrivals lists deliberately don't: a driver
shown a cached runsheet is a driver heading for a trip that was called off twenty minutes ago, with no
way to tell. For those the honest answer to no network is still the browser's own failure.

- **Opening.** `public/sw.js` caches the app shell: `/_next/static/*` and icons cache-first (they're
  content-hashed), and the deck page (`/`, `/help`) network-first with the saved copy as the fallback. It
  never touches `/drive`, `/rsvp`, `/arrivals`, `/api` or any other origin (Supabase).
- **Reading.** Every good load of a wedding is saved in IndexedDB (`lib/offlineStore.ts`,
  `snapshot:<account>:<event>`), and so is the list of weddings (`events:<account>`). With no network
  the deck opens that copy, with a banner saying when it was saved and a grey *Offline* chip by the
  bell. Money-only data (expenses, files) is never saved, so a coordinator's phone doesn't carry it. When
  the connection comes back the deck reloads on its own.
- **Writing.** Ticking tasks and checklist items off, adding and editing tasks, and adding and editing
  guests go through `useSync`. With a network the change is sent at once. Without one, or if the request
  dies on the way, it shows on screen straight away and waits in the outbox (`lib/outbox.ts`,
  `outbox:<account>`). The outbox is flushed in order when the connection returns, when the tab is looked
  at again, and every 30 seconds while anything waits; the chip says *Offline · 3 waiting*, then
  *Syncing…*, then *All saved*. A change the database refuses (permissions, a full room) is dropped with
  the reason, so it can't block the rest. New rows get their id on the device, so a task added offline
  can be ticked off offline too.
- **Collisions: last write wins, and you're told.** Before an offline edit lands, its row's `updated_at`
  is compared with the one the person saw (migration 20261020 keeps `updated_at` moving on every table
  the outbox writes). If someone else changed it meanwhile, the edit is still applied, and a toast says it
  was saved over theirs.
- **Still needs the network:** cabs and dispatch, sharing and invitations, deleting, room assignments,
  parties, bulk edits and uploads, vendors, bookings, ceremonies, messages, expenses and file uploads.
  While offline their controls aren't offered (`canEditOnline` in `app/page.tsx`, and Transport's
  `canEdit`), and the offline banner says what still works.
- **Signing out clears it.** A deliberate sign-out deletes this device's saved copies, its list of
  weddings and its outbox, after a warning if edits are still waiting to send. A session that simply
  expired keeps them, so the deck still opens without signal.

### One browser, one subscription

There is a single worker at scope `/`, so a browser has exactly **one** push subscription shared by all
three surfaces. `push_subscriptions` is therefore keyed on `(endpoint, audience)` rather than on
endpoint alone: a phone signed in as a driver and left open on the deck is subscribed twice, correctly,
and hears about both. Turning the switch off deletes only that surface's row and leaves the browser's
subscription alone — unsubscribing would silence the others.

### How a notification actually gets sent

The database decides who should hear something; a Next route does the encrypting.

1. `rides_push_notify()` fires on the ride write, builds the wording, and **gathers the matching
   subscription rows itself**.
2. `push_dispatch` posts them to `/api/push` through `pg_net`, with a shared secret.
3. That route signs with VAPID, encrypts per subscription, and sends.

The route holds **no database credentials of any kind** — that is the point of the split. It needs a
VAPID private key already; giving it a service-role key as well would turn one leaked environment
variable into read access over every guest, driver and ride. The worst a stolen shared secret buys is
sending notifications to endpoints the holder already knew.

Notification tags are the same notice ids the in-app feed dedupes on (`ride:<id>:en-route`), so when
the app happens to be open the two collapse into one line in the tray instead of saying it twice.

### What it will not do

There is **no repeating nag over push**. The driver console still chimes every twenty seconds while it
is open and a trip is unaccepted, but that is the open tab doing it. One push per event, by choice.

**A trip nobody has accepted** is the one time-based push. It has no row change to fire a trigger on —
it becomes true because time passes — so `escalate_unaccepted_rides()` runs every minute on `pg_cron`
(migration `20261001`) and applies the deck's own rule (`overdueUnaccepted` in `useDeckAlerts.ts`):
a scheduled trip, with a driver who hasn't accepted it, assigned more than five minutes ago or picking
up within the hour. The family gets *"A driver hasn't accepted their trip"*, tagged with the same id as
the in-app notice so a phone with the deck open shows it once; the driver gets *"Please accept your
trip"*. Once each, per driver — the ride is stamped (`accept_escalated_at`, `accept_escalated_driver_id`),
and only handing it to somebody else can raise it again. No automatic reassignment: this puts it in front
of a person. Pickups more than two hours past are left to `expire_stale_rides()`.

### Setting it up

Three one-time steps. Until they are done everything degrades quietly: the route answers `503`,
`push_dispatch` returns without posting, and the in-app bell and chime carry on as before.

```bash
npx web-push generate-vapid-keys
```

On Vercel, as environment variables:

| | |
| --- | --- |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | the public half; ships to the browser by design |
| `VAPID_PRIVATE_KEY` | secret |
| `PUSH_SHARED_SECRET` | secret; anything long and random |
| `PUSH_CONTACT` | optional `mailto:` — sent to Google and Mozilla so they have somebody to complain to |

Then in Supabase, so the trigger knows where to post:

```sql
select vault.create_secret('https://<the public site>/api/push', 'push_endpoint_url');
select vault.create_secret('<the same value as PUSH_SHARED_SECRET>', 'push_shared_secret');
```

Use the **public** production origin. The `*-subhadipgithubs-projects.vercel.app` alias sits behind
Vercel deployment protection and would swallow every push without saying so. After the first ride
change, `select * from net._http_response order by created desc limit 5;` should show a 2xx.

## Rooms by night

A room is filled **night by night**, not booking by booking. That is what makes three things possible
that the old one-party-per-room grid couldn't:

- **Common rooms.** A room with beds to spare takes a second party, or a guest on their own — the cousins'
  room, a bed next to an aunt. The database refuses only when a night would go over the booking's
  `room_capacity`.
- **People housed elsewhere on some nights.** A party at one hotel on the 10th is offered another room only
  for the nights it still needs. "Whole booking" fills just those nights; the 10th is skipped and the
  dialog says so.
- **The couple.** *Bride* and *Groom* sit at the top of the picker. A hold takes one bed; the rest of the
  room can be shared as usual. Holds don't go to a guest's RSVP page or a hotel's arrivals list.

**Where.** The Rooms tab's map has a night filter — *All nights*, or one night. On one night each tile is
who sleeps there and how many beds are taken, with a band at the top of who is still without a bed that
night (*confirmed, asked for a room, and the night is inside their ceremonies*). Click a name in that band
to open a room with space for them. On *All nights* each tile has a bar with one cell per night: empty,
partly full, or full. A room used on only some nights is amber, not green. The **Calendar** opens the same
board for any night: click a date heading or a booking cell, then step through nights with the arrows.

**The room dialog** lists the room night by night with everyone in it. Each name can be freed for that
night only (a whole-stay row is narrowed and keeps its other nights), or removed outright. *Put someone in
this room* takes a party, a guest, or the bride or groom, and a scope: *only this night*, *whole booking*,
or *choose nights*. Before saving, it shows exactly which rows it will write. People who don't fit in the
chosen room spill only into rooms that are **empty** that night, never into one where someone already is.
Sharing is a choice you make by picking a room, never a side effect.

**Counting.** The Rooms tiles count room-nights: booked, with someone in, empty, and spare beds in rooms
that already have someone. A party's "placed" figure is its busiest night, so a party moved from room 1
to room 4 between nights is three people, not six. The logic is in `lib/rooms.ts`
(`buildOccupancy`, `placedOnNight`, `planPlacement`) and is tested in `lib/rooms.test.ts`.

**What is free, night by night.** The Rooms tab has four views: *Rooms* (the board above), *List*,
*Timeline* and *Map*. **Timeline** draws every booking as a bar across its nights — a hotel with an extra
block booked later gets a second bar — shaded by how much is in use, with the number still free in each
night and a row along the bottom adding up every hotel. **Rooms / Beds** switches what is counted: a room
counts as in use if anybody is in it, while beds counts every free bed, shared rooms included. Click a
night of a bar to open that hotel's rooms on that night. Vendors → Accommodation bookings shows a compact
copy above its table. Free counts are green (plenty), amber (a quarter or less, or one left) or red
(full) — `availabilityByNight` and `freeTone` in `lib/rooms.ts`.

**Map** puts every hotel with a booking on the map, coloured the same way for the night picked above (or
its tightest night, on *All nights*), with the wedding's venues from Transport alongside. Hotels are pinned
by hand — from a Transport stop of the same name, a pasted Google Maps link (`parseMapsLink` in
`lib/geo.ts` reads place links, `@lat,lng`, `?q=` and bare numbers; a `maps.app.goo.gl` share link carries
no coordinates), or a click on the map — and never geocoded, so the hotel list goes to no third party.
Pins live in `hotels.lat`/`lng` (migration `20261009_hotel_coordinates.sql`).

**A booking that varies.** Booking form → *Night by night* (`BookingVariations`): fewer rooms on some nights ("3 on the 9th, 5 from the 10th"; rooms 1..N are the ones booked that night), and any room with its own size, for the whole stay or one night (most adults, most kids). *Kids per room* is the booking's default kids limit. Overrides live in `room_booking_nights` and `room_slot_capacity` (migration 20261013), are folded onto each booking at load (`withRoomOverrides`), and every count reads them through `roomsOn()` and `capOn()` in `lib/rooms.ts`. On one night, a room the booking doesn't have that night is drawn hatched and can't be opened. Adults are beds, and the database refuses too many. Kids (2 and under) take no bed. Each room shows **Supported**, or how many kids it is over (`supportOn`), but is never refused. An override that already-placed people don't fit is refused, and one left outside a shrunken booking is deleted.

## Hotel arrivals

Every hotel gets its own **live** list of who is arriving — built from the room allotments, so it changes
the moment a room is assigned, moved or cleared, with nothing to resend. **Rooms → Arrivals by hotel** has a
row per hotel with a booking: how many people and rooms it's expecting, and whether the hotel has seen the
latest version.

**What the hotel sees**, at `/arrivals/<token>` (no account; the token is the key): per party, the name,
how many people, their rooms here and the nights in each, check-in and check-out, each member's name and
meal preference and whether they've confirmed, and the room notes. Grouped by the day they arrive, with
totals and a meal tally for the kitchen at the top, and a Print button — it prints as a clean sheet. It
refreshes itself every minute while open. **What it never sees**, by the family's decision: phone numbers,
travel details, costs, other hotels, or anyone not staying there. Declined guests drop off it.

**Did they see the change?** Opening the link records when, and which version of the list (a fingerprint
of exactly what they'd see). The deck compares that with the list as it stands: *hasn't opened their link
yet*, *has seen the latest list*, or *rooms changed since the hotel last looked — worth a message*. That's
the prompt to nudge the front desk after moving someone.

**Sharing it.** *Send on WhatsApp* opens a message to the hotel's contact number (or the contact picker if
there isn't one) saying the link keeps itself current. Copy, open (to see exactly what they see), and — for
editors — *new link*, which kills the old one at once. The per-guest assignment form's notes field says
the hotel sees it.

**One definition.** The list is built once, in `hotel_arrivals_list()` (migration `20261002`), and both
the hotel's page and the deck's preview read it — they can't drift apart. A party is placed through its
numbered room slots, a guest assigned on their own through theirs; a whole-stay assignment covers every
night of its booking, a per-night one its own date.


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
| **Coordinator** | Read the whole deck except money (guests, rooms, ceremonies, transport, tasks, the invitation, and vendors' names and contacts), to help run the day. Ticks off tasks given to them; changes nothing else and sees no money: no costs, payments, expenses or files. |
| **Guests & rooms coordinator** | Like a coordinator, but only guests, hotels and who's staying where (the Guests, Rooms and Calendar tabs). No transport at all. |
| **Fleet coordinator** | Runs the Transport tab: adds and edits cars, drivers, shifts and places, and plans, dispatches, reassigns, cancels and closes rides. Deletes nothing, can't change the guest booking switch or window, and sees no money. No hotels, rooms or other tabs. |
| **Viewer** | Read everything in the event except money (no costs, payments, expenses or files, since migration 20261030). Nothing else. |

Every data table carries the id of the event it belongs to — `event_id`, except `timeline_events`, whose own `event_id` is already its ceremony slug, so it uses `owner_event_id`. Each table has four policies (select / insert / update / delete) that call `can_read_event()` or `can_write_event()` on that column. Those two, plus `can_admin_event()` and `is_event_owner()`, are `SECURITY DEFINER` and read `event_members` for `auth.uid()`, which is also why a policy *on* `event_members` can consult `event_members` without recursion.

The database is the gate; `lib/eventAccess.ts` is only there so the UI agrees with it. A viewer never sees an "Add guest" button, but the reason they can't add a guest is that Postgres refuses the insert.

**Area coordinators** (migration 20261025). `guest_coordinator` and `fleet_coordinator` see no money, the same as `coordinator`: `can_write_event()` and `can_see_money()` both list the roles they allow, and neither lists these two. The guest coordinator is view-only; the fleet coordinator writes transport (below). The split between the two areas is enforced by the database. The `_read` policies on the transport tables (`authorized_locations`, `fleet_vehicles`, `drivers`, `driver_locations`, `driver_shifts`, `rides`, `ride_guests`, `ride_route_points`, `ride_declines`, plus the live-position channel) call `can_read_area(event, 'transport')`, which refuses a guest coordinator. The policies on `hotels`, `room_bookings`, `room_assignments`, `room_booking_nights` and `room_slot_capacity` call `can_read_area(event, 'stay')`, which refuses a fleet coordinator. `guests` stays readable to both, because a ride names its guests. The rest of the deck (vendors, ceremonies, the invitation, tasks, messages) is hidden by the deck rather than refused by the database: `tabsFor()` in `lib/eventAccess.ts` narrows the tabs, and a remembered tab outside them lands on the coordinator's first tab. Ride push notifications skip guest coordinators, and every other family push skips fleet coordinators (`push_jobs_family`).

**Fleet coordinators write transport** (migration 20261027). `can_write_transport(event)` is `can_write_event()` plus `fleet_coordinator`. The insert and update policies on `fleet_vehicles`, `drivers`, `authorized_locations` and `rides`, and all three write policies on `driver_shifts`, `ride_guests` and `ride_route_points`, call it. So do the twelve deck functions behind the Transport tab: `admin_create_ride`, `admin_assign_ride`, `admin_assign_vehicle`, `admin_cancel_ride`, `admin_complete_ride`, `admin_create_driver`, `admin_set_driver_pin`, `admin_set_driver_shifts`, `admin_clear_driver_shifts`, `dispatch_ride_for_event`, `redispatch_due_rides` and `seed_transport_locations`. The migration rewrites each from its live definition, swapping only the access check. These stay as they were: the delete policies on cars, drivers, places and rides; `admin_set_transport_booking` and `admin_set_transport_window`, which are event settings; and `driver_locations`. The cost columns of `fleet_vehicles` can't be read by a fleet coordinator (20261015), so they mustn't be written blind either. The trigger `fleet_vehicles_keep_money` keeps them as they were (empty on a new car) for any signed-in caller that `can_see_money()` refuses. The deck hides the rate and cost fields and leaves them out of the save. In `lib/eventAccess.ts`, `canWriteTransport()` mirrors the function, and a fleet coordinator is no longer `isViewOnly()`.

Three things RLS can't express on its own are functions instead:

- `create_event(name, date, location)` — writes the event and its owner membership together. An event with no owner row would be unreachable by everyone, so there is deliberately no insert policy on `events`.
- `invite_to_event(event, email, role)` — resolving an email to an account means reading `auth.users`, which clients cannot. Adds the membership straight away if the account exists, otherwise records an invitation.
- `transfer_event_ownership(event, new_owner)` — demote-then-promote, in that order, so the one-owner index is never tripped.

**Deleting.** Guests, vendors, cars and room bookings each have a Delete action, and Guests, Vendors and Bookings can delete a selection. The owner and admins can delete anything. An editor can delete only what they added: `created_by` is stamped by the database from `auth.uid()` (never by the client) and frozen on update, and the delete policies call `can_delete_row()` (migration 20261010). A row added before that migration has no creator, so only the owner or an admin can delete it. Deleting a guest also removes any room they held on their own. A party's rooms stay with the party.

**Deleting drivers and rides** is for the owner and admins only (migration 20261025; until then any editor could, through RLS, though the deck never offered it). A ride can't be deleted while it is under way: cancel it first. Deleting a ride that hasn't happened yet tells its guests and driver it's cancelled. Deleting a driver isn't guarded. Their upcoming auto-dispatched trips go back to dispatch, and trips booked by hand on their car go to the car's next driver or wait on the car. A trip under way is left with no driver, and past rides no longer show who drove. The confirm dialog gives these counts before anything is sent.

**Money: the owner, admins and editors only.** `can_see_money()` holds for those three roles. Every coordinator, and since migration 20261030 a viewer, is kept out, and the database enforces it everywhere:

- Expenses and attachments, and their Storage objects, are refused to the others by RLS. So are catering rates (`catering_rates`) and the saved recap's money (`event_recap_money`), from migration 20261031.
- The cost columns on `vendors` (`total_cost`, `amount_paid`), `room_bookings` (those plus `payment_status`) and `fleet_vehicles` (those plus `rate_amount`, `extra_hour_rate`, `extra_km_rate`, `extra_charges`) can't be read from the tables at all (migration 20261015). Signed-in users keep `select` on every other column and keep writing costs as before. The money is read from three views, `vendor_money`, `room_booking_money` and `fleet_vehicle_money`, which return rows only where `can_see_money()` holds. `lib/money.ts` (`selectWithMoney`) reads each table and its view and merges them by id. A coordinator's or viewer's rows come back with no cost.
- **Any SQL that runs as the caller can't `select *` from those three tables** any more (it needs every column). The two room triggers that did were moved to `security definer` in 20261016. Name the columns, or run as the owner.
- **Adding a column to one of those three tables** needs `select public.grant_non_money_columns();` after it, and the column added to the list in `lib/money.ts`. Otherwise the deck can't read it.

The deck also hides the Overview's money band, Balance due, the money columns and the money in every export.

A member can always remove themselves (Sharing → Leave). The owner cannot be removed, demoted, or have their role edited by anyone, including an admin — handing the event over is the only way out of being the owner.

## Rituals, tasks and automation

A wedding is a run of rituals, and which ones depends on the families' traditions. The deck now knows them, lays out the work each one needs, says who should do what by when, and chases it.

**Traditions and templates.** Starter packs ship for Hindu (Bengali, North Indian / Punjabi, South Indian, Marathi, Gujarati), Muslim, Christian and Sikh weddings (`supabase/seed/20261017_ritual_starter_packs.sql`). Each tradition has rituals placed relative to the wedding day (`day_offset`: Gaye Holud on the day, Aiburobhat two days before), and each ritual has tasks due relative to its own date, a default role and an optional checklist (a samagri list). **They are starting points to review, not rules**: customs differ by family and region. The templates are app-wide and only an **app administrator** may edit them, at `/admin/templates` (linked from Profile for an admin). That is a separate, app-wide role from any wedding's own Admin.

To make yourself the first app administrator, once, in the SQL editor:

```sql
insert into public.app_admins (user_id)
select id from auth.users where email = 'you@example.com';
```

**A wedding picks its traditions** when it is created (the event picker), or any time from *Set up rituals* (Tasks, the Events tab, or the *Your day* card). More than one is fine, for an interfaith or two-region wedding. The wizard previews every ritual with its date, side and task count; untick what you don't do; *Add* calls `apply_traditions()`, which writes the ceremonies (`timeline_events`, under the wedding's umbrella event when there is one) and the tasks. Applying again never duplicates, and a ceremony you already made by hand is adopted rather than duplicated when its name matches the ritual or one of its aliases (Gaye Holud is also "Haldi", Biye "Wedding", Bou Bhaat "Reception"; app administrators edit the aliases). Deleting a ritual's ceremony removes its unfinished template tasks with it (migration 20261021). Family-only rituals (`is_private`, such as Dodhi Mangal) aren't ticked by default for new guests. Everything is the wedding's own copy afterwards: rename, move or drop it on the Events tab. **Moving a ritual's date moves its unfinished tasks with it.**

**Tasks** (`tasks`, Tasks tab): *Mine* (given to me, or to my role with nobody named), *By ritual* (with a progress bar per ritual, also shown on the Events tab), *Everything* and *Overdue*. Quick add, tick to complete with **Undo**, checklists, assign to a person or a role, CSV export. Editors and up can change any task. **A coordinator can tick off only work given to them or to coordinators** (`task_set_status` / `task_toggle_item`); otherwise they stay read-only. Any suggestion under *What needs you* can be turned into a task in one tap.

**Your day**, at the top of the Overview, is written for its reader: today's rituals (time, venue, dress code, a countdown) or the next one, my work due now, and for the owner and admins the team's overdue and unclaimed tasks and today's arrivals. A coordinator gets the run of the day and who is arriving. No money appears in it.

**Automation: auto-plan, never auto-send** (`20261018_task_automation.sql`, pg_cron). Pushes go to the family's own team only, never to a guest or a vendor.

| Job | When | What |
| --- | --- | --- |
| `wcd-task-reminders` | every 15 min | Due within 2 hours: one push per person listing their tasks. Overdue: one push per person. A day overdue, or urgent and overdue: the owner and admins hear about it. Each stamped once (`reminded_at`, `escalated_at`, `owner_escalated_at`); changing a due date earns a fresh reminder. |
| `wcd-ritual-start` | every 15 min | A ritual starting within the hour: "Haldi at 10:00 · 3 tasks still open", to every member. |
| `wcd-daily-digest` | 07:30 IST | Each member with notifications on gets their day: today's rituals, their open and overdue tasks, arrivals. Silent when there is nothing to say. |

Tasks that open and close themselves (`auto_key`, once per wedding): a guest who confirms and asks for a room but has none opens *Find a room for …* (editors, 48 h), closed when a room is assigned; a vendor given a cost with nothing paid opens *Pay the advance to …* (owner, 3 days), closed once anything is paid.

Any member may now turn notifications on (`admin_save_push_subscription` used to need edit rights), so coordinators get their reminders and digest.

**Choosing what reaches you** (Profile → Notifications, `member_prefs`, migration 20261019): per wedding, each member switches My tasks, Rituals starting, Morning digest and Cabs on or off, and can set quiet hours (IST, may wrap midnight). `member_wants()` applies it inside every push builder (`push_jobs_family`, `push_jobs_user`, `push_jobs_role`), reading the category off the tag each push already carries. During quiet hours only cabs ring. No row means everything on.

**In the open deck**, the bell polls tasks every minute (`useDeckAlerts`) and rings for a new task given to you, one reassigned to you, and one of yours becoming due today or overdue. A task due tomorrow is not news; one that crossed into overdue is.

**Feedback that can be taken back.** Toasts carry an action: *Undo* after ticking a task off or deleting a guest, vendor or booking (the rows leave at once, and the delete is sent after six seconds, or as soon as the page is hidden or closed, whichever comes first; Undo after that says it was too late), *View* after making a task. Warning and offline tones, at most four on screen, and a toast with the same key replaces the last.

**For someone new:**
- *Getting started* on the Overview, for the owner and admins: date, traditions, team, guests, a hotel booking, the first invitations. Worked out from the data, not ticked by hand, and gone when all are done or dismissed.
- A one-time welcome for each invited member saying what their role can do, with a shortcut or two.
- One tip on the first visit to Tasks, Rooms, Guests, Transport, Vendors and Events, dismissed for good (`wcd.tips.<account>`).
- A *What's new* toast once per release (`WHATS_NEW` in `app/components/Onboarding.tsx`; bump its id to announce the next one).

## Expenses and files

The Vendors tab is the one place for money and the paper behind it.

- **Money tiles**: Total cost, Paid so far, Left to pay and No cost yet sit at the top of the tab. Each one narrows the vendors and the expenses to what it counts, with a *Clear* chip to go back to the whole list. The Overview's Money tiles, its money suggestions and the header's *Balance due* open the tab already narrowed.
- **Car hire**: a transport vendor with no total of its own is costed from its cars on the Transport tab (each car's hire cost and paid), so a fleet priced car by car reaches the totals. A vendor with its own total keeps it, and its cars are then an itemised part of it, as linked expenses are. Cars with a cost but no vendor are named under the tiles, not counted (`lib/vendorMoney.ts`).

- **Miscellaneous expenses**: spending that isn't a vendor (tips, puja, printing, a taxi), with amount, paid so far, date, who paid, a category and notes. One tied to a vendor is an itemised part of that vendor and is **not** counted again. Only unlinked ones go into the Overview's money, as *Miscellaneous expenses*. Export from the section's Actions menu.
- **Files**: every vendor (its edit form, row menu → *Files…*, or the Files column) and every expense can carry files. Photos, PDF, Excel, CSV, Word and text, up to 15 MB each. Phone photos are cut down to 1600px on the device before upload, which also drops their location data. SVG and HTML are refused, since both can carry script.
- **Preview**: a photo, a PDF in the browser's own viewer, a spreadsheet (SheetJS, imported only when one is opened, and rendered as text cells, never HTML) or a CSV, with previous/next and Download. Word and other files download.
- **All files**: every attachment in one list, searchable and filterable by kind.

The bytes live in a private Storage bucket, `deck-attachments`, under `<event_id>/<vendor|expense>/<id>/…`, and are only ever opened through a five-minute signed link. The `attachments` row is what lists and deletes a file. Its delete follows the same owner/admin/creator rule, and Storage refuses to delete the bytes while a row the caller may not delete still points at them. SheetJS is installed from its own CDN tarball (`xlsx-0.20.3`), because the `xlsx` package on npm is stuck at 0.18.5, which has known advisories.

## Catering and the recap

**Catering** (its own tab) has one card per ceremony, and each ceremony can have several meals (lunch, dinner) told apart by a name. A meal holds its caterer (any vendor, caterers first), its menu course by course with each dish marked veg, non-veg or jain, and three plate counts side by side:

- **Estimated**: from the guest list every time, never stored. Confirmed people at the ceremony (its own head count where a family gave one) by their invitation's meal preference, the same count as the plate tiles on Guests. *Not decided* (no preference, something else, or nothing said) is shown on its own. Kids aged 2 and under are never a plate, and older children are already among the adults, so kids' plates and staff or vendor meals are entered by hand.
- **Guaranteed**: the number given to the caterer. *Fill guarantee from estimate* counts the undecided as veg and adds a buffer (0–50%), rounded up line by line, keeping whatever kids and staff numbers are already there. The database stamps when the count was given.
- **Served**: what the caterer says went out, from their final count or bill, entered after the meal. The difference against the guarantee reads green within 5% either way.

**Pricing** is per meal, for those who see money, and follows however the caterer quotes: a rate for each meal type, one rate a plate (kids and staff at their own rate if given), a package for a number of plates with an extra-plate rate past it, or not priced here. The bill is on the guaranteed count, the served count, or whichever is more. It's for comparing plates only: the money totals keep using the caterer vendor's own cost on Vendors, so nothing is counted twice. The arithmetic is in `lib/catering.ts`.

**The Recap** is a sub-tab of Overview, and the Overview's *Days to go* tile opens it once the wedding is over. It shows:

- the guests (invited, confirmed, declined, no reply, how many replied);
- each ceremony's attendance and its plates estimated, guaranteed and served;
- the stay, the cars, and the tasks done and left open;
- for those who see money, committed and paid by category, the cost per confirmed person, and the catering bill;
- notes for highlights and lessons.

It's worked out live (`lib/recap.ts`) until an owner or admin saves it. From then on everyone sees the saved figures, so deleting guests' details after the wedding doesn't rewrite it. It can be saved again. The money half is saved separately and read only by those who see money. *Print* prints the recap alone, without the deck around it, and *CSV* gives one row per meal.

Writes on both tabs go straight to the database. Their controls are hidden offline rather than queued.

The catering triggers that keep a meal's ceremony and caterer, and a dish's or rate's meal, inside one wedding stay out of the way for a signed-in caller who can't write to that wedding (migration 20261101). Postgres runs those triggers before RLS on an insert, so their specific errors would otherwise tell a non-member whether a ceremony slug exists in a wedding whose id they knew. RLS now refuses that row the same way whatever it points at. `tasks_check_refs` keeps its checks for everyone, because it also records who finished a task, and coordinators tick tasks off without write access.

## Bulk upload (CSV)

Both long lists can be filled from a spreadsheet: **Guests → Actions → Bulk upload (CSV)** and the same
menu on **Vendors**. It is two steps and a review, in one dialog.

1. **Get the template.** A CSV with the right headings and one example row, filled with the sort of value
   each column wants. Behind "What each column accepts" is the same text, column by column — it is
   generated from the field definitions in `lib/bulkImport.ts`, so the template, the guide and the
   validation can't drift apart.
2. **Upload it back.** Drop the file on the dialog or click to pick one. Nothing is written yet: the
   dialog reads the file and shows, row by row, exactly what it is about to do.

### The name is the identifier

There is no id column to keep track of. A row whose **Name** already exists in this event is an *update*
of that row; a name that doesn't is a *new* one. Matching ignores case and collapses runs of spaces, so
`  rina  das ` finds `Rina Das`. That is what makes the same file safe to upload twice — the second pass
is all updates — and what makes a correction just the same row typed again. Being the key, the name is
never itself rewritten by an upload: `  rina  das ` updates Rina Das and leaves her name spelt as it was
(renaming someone is the edit form's job), and a new row's name has its runs of spaces tidied.

Two consequences worth knowing:

- **A blank cell changes nothing.** On an update the column keeps the value it had, so a sheet filled in
  with nothing but Name and Phone is a phone-number update and not a wipe of everything else. On a new
  row a blank takes the same default the Add form would have used (invited count 1, RSVP draft, every
  ceremony, not travelling in; vendors default to category *other* and ₹0 paid).
- **If two rows in the event already share a name**, neither can be matched — the upload says so and
  skips that row rather than guessing which one you meant.

### What the preview tells you

Four counts across the top — *to add*, *to update*, *unchanged*, *to fix* — and then the rows, with the
ones needing attention first. An update lists which columns it changes. A row that can't be read is
skipped with its reason and its **line number in the file**, and the rest of the file still goes in: one
bad date doesn't cost you the other two hundred rows.

Anything else it does quietly:

- Columns it doesn't recognise are named and ignored, so an exported sheet with extra working columns
  still uploads. (The Vendors export is the import template exactly, so it round-trips as it stands; the
  Guests export carries some derived columns — room assignment, headcount vs invited — which are read-only
  and skipped.)
- The example row deletes itself: it is skipped by name, so forgetting to remove it costs a line in the
  preview rather than a guest called "Example row".
- Semicolon- and tab-separated files are read too, because that is what Excel writes on a machine with a
  comma decimal separator. Quoted commas, embedded newlines and a UTF-8 BOM are all handled.
- Dropping an `.xlsx` says to export it as CSV first, rather than failing at the parse.

### Writing

New rows go in as one bulk insert, every object carrying the same set of columns — PostgREST reads the
column list off the first object in a batch, so a batch where one row happens to have a Notes cell and
the next doesn't would silently drop half the notes. Matched rows are updated a few at a time, since a
bulk update needs one statement per distinct set of values anyway.

If a write fails partway, whatever went in stays in, the list reloads, and the dialog says so — uploading
the same file again then reads those rows as updates and carries on from where it stopped. Everything
here runs as the signed-in account through the ordinary policies, so bulk upload can't reach past what
that person could do a row at a time: the menu item only appears for an editor or above.

## Importing contacts from a phone

**Guests → Actions → Import from phone (vCard)** takes the contact export a phone writes — Contacts →
Settings → Export on Android, share-as-vCard on an iPhone — and matches it against the guest list. Each
contact is either **linked** to someone already on the list, which fills in their Contact field, or
**added** as a new guest, or left alone. The file is read in the browser and never uploaded; only the
numbers that were chosen are written.

It shares its writer with bulk upload. The decisions become the same `ImportPlan` a CSV produces and go
to the same `runImport`, so the insert batching, the progress count and the partial-failure recovery
described above are the same code, not a second copy of it.

### A phone book is searched, not read

The number that sets the shape of this screen is that a real export holds well over a thousand contacts
and a wedding has a few dozen guests. So the dialog never asks anyone to work through the file: it opens
on the contacts that look like somebody on the list, everything else is behind the search box, and
**every contact starts at "leave alone"**. The alternative — a list that defaults to importing — turns
one careless press into fifteen hundred guests.

### Reading the file

A `.vcf` is mostly photographs. A 3 MB export is typically 1,500 contacts and 1,400 base64 thumbnails
folded over hundreds of lines each, so `PHOTO` and its continuation lines are dropped as they are read
rather than joined into a string and discarded afterwards — the difference between 60 ms and a locked-up
tab. Beyond that the reader has to survive what phones actually write: folded lines (a leading space
continues the one before), quoted-printable values (`=C3=A9`, folded by ending a line with `=` and *not*
indenting the next, which the ordinary unfolding rule misses — and decoded as *bytes* in the card's
`CHARSET`, since each `=XX` is one byte of UTF-8: reading them as characters turned "Renée" into
"RenÃ©e" and every Bengali name an Android phone exported into noise), and vCard 2.1 cards with no `FN` at all,
whose name has to be rebuilt from the structured `N:family;given;…`.

Numbers are normalised through the same rules the WhatsApp links already use, so a bare ten-digit number
is read as Indian and what lands in `contact` is `+91…`.

### Confidence has to run both ways

A match is pre-ticked only when the contact and the guest are each other's *only* good answer.

Asking just "does this contact point at a single guest" is the obvious check and it is wrong, in a way a
phone book finds immediately: an address book holds "Alok Kumar" and "Alok Kumar Oracle", "Mukul Bansal"
and "Mukul Bansal Bglr", a number each. Each one points at a single guest, so each one ticks itself, and
the dialog opens with two contacts fighting over one guest — a conflict the reader didn't create and has
to clear before they can begin. A guest claimed by more than one confident contact is therefore left
untouched, which puts the question where it belongs: which of these two numbers does he answer.

Everything below that bar is a suggestion with its reason written underneath — "every part of the
guest's name is here, plus a label", "shares only 'sen'" — and no tick.

### What it refuses to write

Two contacts onto one guest, a name being added that is already on the list, and the same name added
twice all become skipped rows with the reason spelled out, rather than a duplicate guest or a number
silently overwriting another. A guest who already holds the number being linked reads as "already has
that number" and is not written at all.

## Guest RSVP portal

Each guest row has an unguessable `rsvp_token` (uuid). Their personal link is:

```
https://wedding-command-center-orcin.vercel.app/rsvp/<rsvp_token>
```

From the Guests tab, the row menu offers **Copy RSVP link**, **Send RSVP link on WhatsApp** (pre-written invite message), **Send event details on WhatsApp** (see "Sending a ceremony's details") and **Preview their RSVP page**. Once a guest replies, the RSVP cell shows `self-replied <date>` with their headcount and stay dates.

### The invitation around the form

The page is an invitation first and a form second, and it is dressed for a Bengali wedding. Kalighat pat paintings, alpana, shola-pith lace, the Prajapati butterfly, a laal-paar border, marigold torans and diyas carry the feeling. There is no Bengali script, so every guest can read it. Top to bottom:

0. **The room it sits in** (`InviteRoom.tsx`), which grows with the screen:
   - **A phone** gets a marigold toran across the top.
   - **481px and up** adds alpana in the corners.
   - **1024px and up** adds diyas with flickering flames.
   - **1200px and up** adds the bridal tray and the tattva fish in the margins either side of the card, and the Howrah skyline. The column widens to 720px.

   The card itself has a kantha running stitch round its inside edge.
1. **The parchment scroll** — a rolled scroll, tied with a thread, that the guest taps to unroll. The couple's names, the date and the guest's own name are inked in line by line, then *Open invitation* lifts it away. Shown once per link per browser session (`sessionStorage`), always skippable, and already open (no roller travel) for anyone with reduced motion turned on. It is pure CSS — paper colour, foxing, grain and rollers all come from the `--parchment-*` tokens in `globals.css`, so it follows light and dark. A Prajapati seals the roll and flies off as the thread falls, an alpana turns slowly in the lamplight behind it, and diyas sit on the floor on a wide screen.
2. **The hero** — the couple's photo with a slow drift, their names in the script face (`Pinyon Script`, self-hosted via `app/rsvp/[token]/fonts.ts`, loaded only on this page), the date line, a tagline and a live countdown to the first ceremony, over drifting marigold, rose and rajanigandha petals, mango leaves and rice, with Prajapati butterflies crossing it.
   - **Shubho Drishti:** the first time a guest opens their link in a session, two paan leaves cover the photo while the scroll is up, then part to show the couple. This happens straight away when the scroll is switched off, and never under reduced motion (`ShubhoDrishti.tsx`).
   - **No photo:** the hero falls back to the painted Shubho Drishti scene, then to the old gradient.
3. **The guest's greeting** (a painted vignette per category, as a small oval beside "Dear {name}"). Once they've replied, **the ceremonies in one swipeable frame** rather than a vertical list.
   - Each card has a painted scene of its ceremony, a laal-paar band along the top and the date on a shola rosette.
   - The art recognises Ashirbad, Aiburobhat, Gaye Holud/Haldi, Mehendi, Sangeet, Biye/Wedding, Bou Bhaat and Reception, by slug or by name.
   - Native CSS scroll-snap, with arrows, dots and ←/→. The dots are marigolds that bloom on every ceremony the guest has said yes to.
   - The form itself doesn't use the carousel. It asks the same question as a plain tick list (see below).
4. **The reply.** Sending a yes throws a shower of marigold petals, white petals and rice over the screen, and shows the couple's thank-you painting. After that comes **More from us**, a single folded section. Inside it are **Our moments**, a swipeable photo gallery that opens full screen, and **How well do you know us?**, the couple's quiz. It only appears once the guest has replied, is closed until they open it, and names only what the family has added.
5. A floating **music** button, when the wedding has a track. Nothing plays until the guest taps the scroll (the gesture browsers require); a guest who turns it off stays off on that browser. It pauses when the tab is hidden.

All of it is set per wedding under **Invitation** in the deck: names, date line, tagline, hero photo (plus an optional different photo per guest category), the scroll on/off, the music, the gallery and the quiz. Every piece is optional and each section simply isn't shown until it has something in it. Media is **pasted links only** — no uploads. Drive and Dropbox share links are converted to direct ones as you paste; Google Photos album links can't be (they're a page of photos, not a picture) and the field says so.

### Reply, book a cab, call: the call-outs

**Call** is a green, labelled button fixed in the bottom-left corner (`FloatingCall` in `CallOuts.tsx`), opposite the music button. It stays on every screen and every step, so a question never means hunting for a number. With one contact it dials them straight away (*Call Ravi*). With several, *Call us* opens a sheet (`ActionsSheet`) holding:

- the guest's reply and the way to change it
- the cab, with the family's note
- everyone they can ring, each with Call and WhatsApp

On the Travel & cab pane it offers only the people marked *Handles cabs*, or everyone if nobody is marked.

The sheet is the shared `Modal`: a bottom sheet with a grab handle up to 640px, and a centred dialog above that. It traps focus and closes on Escape or a tap outside.

Under the hero, a single button (`QuickBar`) appears only when there's something to press that isn't the form itself: *Book a cab* for a guest who is coming and can have a car, or *See your cab* once one is moving. On a phone (≤640px) that button also follows the guest down the page as a bar at the bottom of the screen. The bar hides while the button, or any step of the form, is on screen, and while the sheet is open. The music and Call buttons step up out of its way.

The settings for all of this live under **Invitation → What guests can do** (`GuestCallOutsCard.tsx`):

- **who guests can call:** up to four people, in order, each with a name, phone, WhatsApp on/off and *Handles cabs*
- an **Accepting replies** switch and a *reply by* date
- **people per invitation, at most** (1–10, default 5), which caps both the headcount chips and the cab form
- **rooms:** the first night guests can arrive and the last day they can leave. Either can be blank, meaning no limit on that side.
- the cab switch (the same one as on Events)
- a one-line cab note

**Closing replies locks every guest page, and the database enforces it.** With the switch off, `rsvp_submit` refuses every reply, and the guest page becomes a details page with nothing about replying on it: no form, no summary of their answer, no *Replies have closed* note, and no reply section in the Call sheet. Everyone invited sees their ceremonies (date, time, venue, map), whatever they answered. A guest who is coming also gets their room and the *Travel & cab* pane. That includes a guest the family marked as coming without a reply from the link. The Call button stays for anyone whose plans have changed. A guest who declined also gets one line above their ceremonies, so the venues and times don't read as if they're still expected. By default it says *We're sorry you can't make it, and we'll miss you. These details are here in case your plans change — if they do, just give us a call.* The family can switch the line off or write their own (up to 300 characters) under **A note for guests who declined** (`20261024_declined_guest_note.sql`). `rsvp_invitation` fills the setting in only for a guest whose status is *declined*, so it never reaches anyone else's page. A database without the migration shows the built-in line. The *reply by* date is only a reminder, and the switch is the one gate. A database without `20261004_invitation_callouts.sql` shows the page exactly as before, minus the call tile. The list of contacts is `events.invite_contacts` from `20261005_invitation_contacts.sql`, which filled it once from 20261004's single contact and cab-desk number. Those older columns are no longer read.

**The headcount ceiling and the room dates are enforced in the database too** (`20261006_invitation_reply_limits.sql`). `rsvp_submit` caps the headcount at the wedding's own limit. It refuses a room whose departure is before its arrival, or whose dates fall outside the window. The page says the same things under the fields first, through one rule in `lib/stay.ts`. On the way in, the migration set each wedding's window from its own ceremonies: two days before the first to three days after the last. For a 10–13 December wedding that's 8–16 December, which is what the page had in code before.

The reply asks one question at a time (`ReplyStep.tsx`), with *Step 2 of 4*, a progress line and Back/Next:

1. *Will you be joining us?* With *Please reply by …* underneath when a date is set. Picking an answer moves on, so this step has no Next button.
2. *Which ceremonies can you make?* A tick list of names, dates, times and venues (`CeremonyChecklist`), with *I'll be at all of them*. This step is skipped when there's only one ceremony.
3. *How many of you, and what would you like to eat?* Tap-to-choose chips.
4. *Do you need somewhere to stay?* This step appears only for guests marked as travelling in. Next stays disabled while the dates don't make sense.
5. *Anything else?* A one-line summary of what they're sending, the note for the family, and **Send my reply**.

A decline is just steps 1 and 5. Back keeps every answer. Enter in a field moves to the next step and never sends early. Focus moves to each new question for screen readers.

On a phone (≤480px) the hero is shorter, so the reply starts on the first screen even on an iPhone SE.

### Invitation art

The paintings and line art were made with an AI image generator, from the brief in [`scripts/invite-art/BRIEF.md`](scripts/invite-art/BRIEF.md). That file has the style, the delivery rules and a prompt for every piece. **Every piece is optional:** each slot draws an SVG until its painting exists, so the page never looks half-built and never requests a file that isn't there.

1. Put the masters (large PNGs) in `E:\Cowork\invite-art-originals\`, outside the repo, with the exact names from the brief.
   The image generator's raw output isn't a master yet: it has no real transparency, and its "line art" sits on tinted paper. So the raw files go in `invite-art-originals\raw\`, and `node scripts/invite-art/prepare-masters.cjs` turns them into masters:
   - **Cuts out the objects** by filling the paper away from the edges until the bold outline stops it.
   - **Cleans the masks** into black on white.
   - **Makes the repeating strips seamless** (toran, laal paar) by tiling each strip with its mirror image.

   Its crops match the October 2026 paintings, so check the crop of any piece that gets repainted.
2. Run `npm run invite-art` (`scripts/build-invite-art.mjs`, using the `sharp` that comes with Next). It does three things:
   - **Checks each file:** known name, big enough, and real transparency for objects. A checkerboard baked into the pixels is refused, and it says why.
   - **Builds the outputs:** turns black-on-white line art into masks the page fills with a theme colour, and writes AVIF and WebP at the widths each slot needs into `public/invite/`, with a hash of the master in every file name.
   - **Regenerates `app/rsvp/[token]/artManifest.ts`,** which lists only the pieces that exist.
3. Commit `public/invite/` and the manifest. Because the names are hashed, `next.config.js` serves `/invite/*` as `immutable` for a year, and a repainted piece simply gets a new name.

In code:
- `ArtImage` / `hasArt` in `InviteArt.tsx` cover pictures.
- `artVars()` sets each piece as a `--art-<name>` property on the page, so `globals.css` can use it as a background or a mask.
- Desktop-only pieces are CSS backgrounds inside a `min-width` media query, so a phone never downloads them.
- Painted art gets `filter: brightness(var(--art-brightness))`, which dims it slightly in the dark theme.
- Masks are filled with tokens such as `--alpana-ink` and `--shola`.

All motion uses transform and opacity only. It pauses while the tab is hidden, and it is off entirely under `prefers-reduced-motion`.

**The quiz.** Trivia has a right answer; a poll doesn't. A guest picks once and then sees how everyone answered as percentages — never names — and, for trivia, whether they were right. The server holds the right answer and the counts back until that guest has answered, and an answer can't be changed, so the reveal can't be read off the network tab first. The deck sees the spread per question and a *who knows you best* table that only the deck can see. Switching a question off hides it and keeps its answers; deleting it deletes them.

**Link previews.** `generateMetadata` reads the same `rsvp_invitation` function with the anon key (capped at 1.5 s), so a link pasted into WhatsApp previews as *"Aarav & Meera — you're invited"* with the hero photo, instead of a hardcoded title. It still carries `noindex`.

### The four RSVP statuses

| Status | Means |
| --- | --- |
| `draft` | In the list, invitation not sent. Where every new guest starts. |
| `pending` | Link sent, no reply yet. |
| `confirmed` | They're coming. |
| `declined` | They're not. |

`draft` exists because `pending` used to mean both "waiting on them" and "nobody has contacted them", so *who still needs their invitation* wasn't a question the data could answer. The **Not sent** tile at the top of the Guests tab is that count, and clicking it hands you the rows.

**Sending the link is what ends the draft.** *Send RSVP link on WhatsApp* opens the message and, in the same click, moves the guest to `pending` — but only from a status outside the reply cycle. A guest who has already confirmed or declined keeps their answer if you send the link again, and one already pending stays pending. Nothing else moves a guest off draft on its own: *Copy RSVP link* deliberately doesn't, since copying a link is not the same as handing it over, and a viewer (read-only role) can send the link but can't write the status.

Neither does the guest's own reply care about it — `rsvp_submit` still writes only `confirmed` or `declined`, so someone who opens a link they were forwarded replies normally and their draft ends there.

### Chasing replies

*Awaiting reply* is the chase list, and **Guests → Actions → Chase replies** walks it. WhatsApp can't send in
bulk — and the family wouldn't want it to — so this is a list with one **Send** per person: it opens that
guest's chat with a short reminder and their link already written, somebody presses send, and the row
moves down to *recently reminded*. The same reminder is on a pending guest's row menu, and the RSVP column
says where each one stands (*invited 6 days ago, not reminded yet*, *reminded once, yesterday*).

The rules, in `lib/reminders.ts`:

- **Only guests awaiting a reply.** A draft hasn't been sent anything; confirmed and declined have answered.
- **At most two reminders each.** After that the dialog lists them under *give them a call*, with the number.
- **Three days' rest** after a reminder — and after the invitation itself, which deserves to be read first.
  A guest who went to pending before the send was recorded has no clock and is due straight away.

The wording follows the invitation-voice rules: two or three sentences, acknowledges they're busy, the link
on its own line, and "yes or no, either answer helps us plan" — declining is a normal answer. It's signed
with the couple's names and uses the date line from the **Invitation** tab. **Ask them to reply by** in the
dialog adds a date (remembered per wedding, on this browser); leave it blank and the sentence asks "when you
get a moment" instead. There is no reminder template to edit yet; the Invite messages templates are for the
first invitation.

Sending the link now also stamps `invite_sent_at` (the first time only), and each reminder stamps
`last_reminded_at` and bumps `reminder_count` — migration `20260930`. A viewer can open the messages, but the
deck can't record them, and the dialog says so.

### Sending a ceremony's details

Once a guest is coming, what they ask next is *where, and what time?* Two places send the answer on
WhatsApp, both built by `lib/eventDetails.ts`:

- **Events → Send** on a ceremony row lists everyone invited to it, with a preview of the message and one
  **Send** each. It sends either *all their ceremonies* (the default, so someone asked to three gets one
  message, not three) or *only* this one. Like Chase replies it's a list to walk: WhatsApp can't send in
  bulk, each Send opens that guest's chat, a person presses send, and the row ticks to *Sent* for as long
  as the dialog is open. Nothing is recorded on the guest.
- **Guests → row menu → Send event details on WhatsApp** sends one guest every ceremony they're invited to.

Each ceremony is a block, earliest first: the name in bold, then *Date* (`Thursday, 10 December 2026`),
*Time* (`6:30 PM – 10:00 PM`, or `9:00 AM onwards` with no end time), *Venue* (name and address), *Map*,
and *Dress code*. Anything not filled in on the ceremony is left out rather than printed as blank — the
dialog warns which of date, time, venue or map a ceremony is missing, so it can be fixed first. *Map* is
the pasted map link if there is one, otherwise a Google Maps search for the venue name and address; a
venue name on its own isn't searched, since "Sen Bari" alone could land anywhere. Dates and times are
put together from their parts, not one locale call, so the text is the same from every phone.

A guest the family has given a room also gets **Where you're staying** after the ceremonies (in both
the *all* and *only this one* sends): *Hotel* (name and location), *Room* (its label, else its number),
*Check-in*, *Check-out* — the morning after the last night — and *Map*, the hotel's location as a link
or a Google Maps search. It reads the same rows as the guest's RSVP page (`rsvp_room`): their own rooms
and their party's, never a bride/groom hold. Rooms at one hotel over consecutive nights are one stay,
so a party spread over two rooms, or placed night by night, gets one check-in and one check-out. A guest
with no room yet gets no stay section.

The built-in wording follows the invitation-voice rules — one emoji, plain labels a grandparent can read
aloud, signed with the couple's names from the **Invitation** tab. A slug in `events_invited` with no
ceremony behind it is skipped, family-only ceremonies are included for the guests invited to them, and a
guest with no usable number gets WhatsApp's contact picker with the message filled in. Sending is a read,
so a viewer can use both.

**Writing your own wording.** **Invitation → Messages → Event details message** has two boxes, because
part of the message repeats:

| Box | Placeholders |
| --- | --- |
| **The message** — greeting and sign-off | `{{name}}`, `{{ceremonies}}` (*Haldi, Sangeet and Reception*), `{{events}}` (where the ceremonies go), `{{stay}}` (their hotel and dates; added straight after `{{events}}` if the wording doesn't mention it), `{{couple}}` |
| **Each ceremony** — written once per ceremony | `{{event}}`, `{{date}}`, `{{time}}`, `{{venue}}`, `{{map}}`, `{{dress_code}}`, `{{note}}` (the ceremony's note to guests) |

Clicking a placeholder puts it at the cursor, and the preview beside the boxes is the real message for a
guest on the list. One rule makes a template safe for ceremonies that aren't fully filled in: **a line
whose placeholders all come out empty is left out**, so `Time: {{time}}` disappears for a ceremony with
no time yet rather than going out as a bare *Time:*. A placeholder the app doesn't know (a typo) is left
as typed, so it shows up in the preview.

The wording lives on the wedding's own row (`events.details_message`, `events.details_item`, migration
`20261023`), so the whole family sends the same thing, and — like the rest of the invitation's wording —
only the owner and admins can change it. A box saved as the built-in wording, or left empty, is stored as
`null` and keeps following the app's default; **Use the built-in wording** puts both back. On a database
without the migration the card says so and the built-in wording goes out.

**Guest links use the real site.** The link in an invitation or reminder is built from
`NEXT_PUBLIC_SITE_URL` when it's set, like the driver links already were. It used to be whatever address
the deck was open on, so an invitation sent from a Vercel preview (which sits behind Vercel's login) sent
the guest to a sign-in page.

### The tiles above the guest list

Two rows, and they read as one funnel: who has answered, and then what the answers cost us in beds.

**Every tile counts people, not rows.** A guest row is one *invitation*, and it stands for as many people as its `invited_count` — rooms and plate counts are sized from that number, so a list of 31 rows that invites 84 people has to say 84. The big number on each tile is people; the line under it is how many invitations that is. A confirmed guest who replied with fewer people than we set aside shows that smaller number underneath instead (`10 actually coming` against 12 seats) — `rsvp_submit` clamps a reply to `invited_count`, so it is only ever the same or fewer, and the gap is seats we're holding that nobody will sit in.

| Invitations | Counts |
| --- | --- |
| Total invited | Everyone on the list, whatever they've replied |
| Not sent | Still `draft` — nobody has been handed their link |
| Awaiting reply | `pending`: link sent, no answer. The chase list |
| Confirmed | Seats held for the guests who said yes |
| Declined | Said no; their seats are free again |

The second row is accommodation, and it hangs off the **confirmed** guests only. A bed held for someone who hasn't replied is a guess, so nothing in that row counts them.

| Accommodation | Counts |
| --- | --- |
| Beds needed | Confirmed guests who asked for a room |
| Beds assigned | …of whom these already have one |
| Awaiting a room | The shortfall. The number the Rooms tab has to close |
| Stay not answered | Confirmed, travelling in, hasn't said either way |
| If the rest say yes | Rooms already asked for by people still to reply |

*Stay not answered* is the gap the other two tiles can't show: `accommodation_needed` is three-valued, and a `null` is neither demand nor its absence. It counts only out-of-station guests, since the RSVP page puts the room question to nobody else. *If the rest say yes* is the forecast — not demand today, but what lands on top if every outstanding invitation comes back a yes, which is the number worth holding rooms against.

**How a bed is counted as found.** A guest assigned to a booking on their own is placed outright; that path carries no headcount, which is how the Room column reads it too. Everyone else gets a bed through their party, and a party's rooms are counted once for the party rather than once per member. A party is short only against members who have **confirmed and asked for a room** — a member who declined must not make their party read as under-housed. Where a party's rooms hold some of its people but not all, every one of its members stays under *Awaiting a room*: the data says the party is a bed short, not which person it is.

### Adults, kids, and a count per ceremony

An invitation's *Invited count* is its **adults (over 2)**, and it alone is counted, in every seat, plate, bed and room. **Kids (2 and under)** are recorded on `guests.invited_kids` and shown (`+1 kid` under the count, in the Total invited tile and the ceremony table) but never added. A guest can also bring a different number to one ceremony: *Count per ceremony* in the guest form writes `guests.event_counts` (`{ "haldi": { "adults": 2, "kids": 0 } }`), capped at the invitation's adults by the database so beds stay right (migration 20261012). With ceremony chips picked, a guest counts the most they bring to any one of them (`scopedSeats`), and the Overview and Events tables count each ceremony with its own numbers (`eventSeats`). Rooms are sized from the whole invitation, since a bed is for the stay. The RSVP page asks guests to leave out little ones aged 2 and under. Bulk upload takes a **Kids** column (also read as *Kids (2 and under)*, so an exported list goes back in).

### Plates

A third row, also out of the confirmed guests, because the caterer counts heads and nothing else aggregated `plate_preference`. Six buckets: the four the RSVP page offers (`veg`, `non-veg`, `jain`, `no preference`), plus **Other** and **Not said**.

The admin's own field stays free text — a caterer's question is not always one of four — so the count normalizes rather than trusting the value: `normalizePlate` in `lib/format.ts` folds `Veg`, `vegetarian` and `pure veg` onto `veg`, `Non Veg` and `nonveg` onto `non-veg`, and so on. Anything genuinely different lands in **Other**, whose tooltip lists what those rows actually said, so a `gluten free` stays visible rather than being quietly averaged away. **Not said** is confirmed guests with nothing on the row at all — the ones the caterer still needs settled. The guest form suggests the four through a `datalist`, which keeps the field free text while stopping most of the drift at the source.

### Counting one ceremony at a time

`events_invited` means the sangeet and the reception are different headcounts, and a venue only cares about one at a time. The chips above the tiles scope **everything below them** — all three bands, the table, and the export — to the guests invited to the ceremonies picked. They add up rather than replace: haldi *and* wedding counts everyone invited to either. Unpick them all and it's the whole list again.

One thing to know when a filter is on: a party's rooms are booked for the whole party, so whether it is *placed*, and what it is short against, are still measured across all its members. Only the room **estimate** narrows to the members in scope.

### Beds or rooms

The accommodation band has a **Beds / Rooms** toggle. Beds counts people; Rooms counts what those people take, and whichever is not the headline moves to the line underneath — the toggle changes which number is big, never which ones you can see.

Rooms are estimated group by group, and this matters: a party is never put in another party's room, so each party (and each guest not in one) takes `ceil(its people ÷ room size)`. Three guests travelling alone need three rooms, not `ceil(3 ÷ 2)`. Room size is the commonest `room_capacity` across the bookings, falling back to `DEFAULT_ROOM_CAPACITY` (3) while there are none — that reads how big a room is, never how many are free; what's booked and empty is the Rooms tab's question. *Rooms in use* is the exception to the estimate: a party's slots are countable, so they're counted.

### Every tile is a filter

Clicking one narrows the table underneath to the rows it counted, with a line above the table saying what's showing and a *Clear* button; clicking the same tile again clears it. The search box, the ceremony chips and the tile all narrow, so searching inside a focused list works the way it reads. A number that can't hand you its rows is a number you have to go and re-derive by hand, which is how a "7 still without a bed" turns into an afternoon.

**Export follows what's on screen.** *Actions → Export guests (CSV)* writes the rows the table is currently showing — ceremony scope, search and tile filter all applied. Filtering to the seven people still without a bed and then exporting all ninety is the wrong file. With nothing filtered it is still the whole list.

### Beds by night

The Calendar tab has a matching toggle. **Bookings** is the original grid: one row per booking, cells showing rooms assigned / rooms booked, coloured by payment status. **Beds by night** drops the bookings and asks the demand question per day instead, three rows against the same date columns:

| Row | Counts |
| --- | --- |
| Beds wanted | Confirmed guests who asked for a room, on every night their invited ceremonies span |
| Beds held | People actually assigned a room that night |
| Short | The gap, where there is one |

A whole-stay assignment (`assignment_date` null) covers every night of its booking; a per-night one covers only its own date. A night where nothing is wanted reads `—` rather than zero even if rooms are held on it: holding a room on a night nobody needs is a booking question, not a shortfall. The peak in the *Short* row is the night that actually constrains the booking — a total across the week hides it.

### Why a guest link cannot see the rest of the app

- `guests` (and every other table) stays behind RLS — now keyed on event membership rather than the old `family_members` allowlist — and every policy is `to authenticated`, so the anon key reads **zero** rows directly. Verified against a scratch Postgres running the full migration chain: as `anon`, `select * from guests` is refused outright.
- The RSVP page never queries a table. It calls two `SECURITY DEFINER` functions that take the token, resolve exactly one row, and return/update a fixed guest-safe column list:
  - `rsvp_lookup(uuid)` — name, invited count, invited events, and their own previous answers. No id, no contact, no room/vendor/cost data.
  - `rsvp_submit(uuid, ...)` — writes only status, headcount, events, accommodation, arrival/departure, plate, message. Headcount is clamped to `invited_count`, events are intersected with what they were invited to (a guest can narrow, never widen), free text is length-capped, and status must be `confirmed` or `declined`.
- `anon` is granted execute on those two functions and nothing else.
- The invitation adds four more, same shape (token in, one wedding's rows out, derived from the guest row — never from anything the caller passes): `rsvp_invitation` (wording, the hero for this guest's category, music), `rsvp_gallery`, `rsvp_quiz` (answers and counts only once this guest has answered) and `rsvp_quiz_answer` (checks the question belongs to their wedding and the choice is in range; first answer wins). The quiz tables have no write policy at all for guests' answers — the function is the only writer.

### Migrations

Applied in filename order. Paste the file into the Supabase SQL editor (Dashboard → SQL Editor → New query) and run it, then note the date here. Every file is idempotent, so re-running one is safe.

The project also has these recorded in Supabase's own `supabase_migrations.schema_migrations`, under shorter snake_case names (`guest_cancel_en_route`, `driver_profile_photo`, …) — so `list_migrations` over the Management API, or `supabase migration list`, is a second place to check what is actually live. The table below stays the human-readable record; the two are kept in step by hand.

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
| `20260913_transport_fleet.sql` | 2026-09-07 |
| `20260914_driver_shifts_booking_window.sql` | 2026-09-07 |
| `20260915_driver_live_position_channel.sql` | 2026-09-07 |
| `20260916_guest_cancel_en_route.sql` | 2026-09-07 |
| `20260917_driver_profile_photo.sql` | 2026-09-07 |
| `20260918_ride_cancellation_attribution.sql` | 2026-09-07 |
| `20260919_ride_acceptance.sql` | 2026-09-07 |
| `20260920_ride_decline_and_gate.sql` | 2026-09-08 |
| `20260921_driver_ride_history.sql` | 2026-09-08 |
| `20260922_web_push.sql` | 2026-09-08 |
| `20260923_ride_push_notify.sql` | 2026-09-08 |
| `20260924_transport_booking_switch.sql` | 2026-09-13 |
| `20260925_instant_booking_and_ride_queue.sql` | 2026-09-13 |
| `20260926_rsvp_draft_status.sql` | 2026-09-13 |
| `20260927_invitation_experience.sql` | 2026-09-22 |
| `20260928_private_driver_positions.sql` | 2026-09-26 |
| `20260929_db_housekeeping.sql` | 2026-09-26 |
| `20260930_rsvp_reminders.sql` | 2026-09-26 |
| `20261001_unaccepted_trip_escalation.sql` | 2026-09-26 |
| `20261002_hotel_arrivals.sql` | 2026-09-26 |
| `20261003_shared_rooms_by_night.sql` | 2026-10-28 |
| `20261004_invitation_callouts.sql` | 2026-10-28 |
| `20261005_invitation_contacts.sql` | 2026-10-28 |
| `20261006_invitation_reply_limits.sql` | 2026-10-28 |
| `20261007_fleet_contracts_planned_rides.sql` | 2026-11-08 |
| `20261008_rides_planned_by_index.sql` | 2026-11-08 |
| `20261009_hotel_coordinates.sql` | 2026-11-26 |
| `20261010_creator_and_delete_rule.sql` | 2026-11-29 |
| `20261011_coordinator_role.sql` | 2026-11-29 |
| `20261012_guest_kids_and_event_counts.sql` | 2026-11-29 |
| `20261013_room_nights_and_capacity.sql` | 2026-11-29 |
| `20261014_expenses_and_attachments.sql` | 2026-11-29 (also creates the private Storage bucket `deck-attachments`) |
| `20261015_money_views.sql` | 2026-11-29 |
| `20261016_room_triggers_definer.sql` | 2026-11-29 |
| `20261017_rituals_and_tasks.sql` | 2026-11-30 |
| `20261018_task_automation.sql` | 2026-11-30 |
| `20261019_member_prefs.sql` | 2026-11-30 |
| `20261020_updated_at.sql` | 2026-11-30 |
| `20261021_ritual_dedupe.sql` | 2026-11-30 |
| `20261022_place_delete_cascades_rides.sql` | 2026-11-30 |
| `20261023_event_details_message.sql` | 2026-12-01 |
| `20261024_declined_guest_note.sql` | 2026-12-01 |
| `20261025_area_coordinators_manual_rides.sql` | 2026-12-05 |
| `20261026_no_double_booking.sql` | 2026-12-05 |
| `20261027_fleet_coordinator_writes.sql` | 2026-12-07 |
| `20261028_edit_rides.sql` | 2026-12-07 |
| `20261029_transport_sweep_every_minute.sql` | 2026-12-09 |
| `20261030_viewer_sees_no_money.sql` | 2026-12-10 |
| `20261031_catering_and_recap.sql` | 2026-12-22 |
| `20261101_catering_refs_after_access.sql` | 2026-12-22 |

`20260908_event_media.sql` stands alone: it repeats everything 20260907 adds, so running just that one file brings the project fully up to date either way — which is what happened here, so 20260907 was never needed separately. It also adds `hero_image_url`, and creates a `timeline_events` row for any slug a guest is invited to that has no event behind it — that mismatch is what leaves an invitation showing no ceremonies.

`001_room_capacity.sql` lives one directory up (`supabase/`) rather than in `migrations/`, and had never been applied — which silently broke assigning a party to a room slot, because the app writes `room_assignments.headcount` and `room_bookings.room_capacity` and neither column existed.

The guest page no longer depends on it to show something: if `rsvp_events` is missing or returns nothing, the RSVP page falls back to the slugs on the guest's own row and still lists every ceremony they're invited to, minus the venue detail.

`20260909_guest_room_view.sql` adds `rsvp_room(token)`, the third guest-safe read. Once a party is assigned to a room in the Rooms tab, everyone in that party sees the hotel, room number and check-in/out dates on their own RSVP link. It deliberately returns no cost, no internal notes, and none of the other occupants' names.

`20260910_message_templates.sql` moves the invite wording out of the code. `message_templates` holds as many versions as you like; a partial unique index (`is_active` where `is_active`) means the database itself allows only one active row, and `set_active_message_template(id)` switches it in one call. Manage them under **Invitation → Messages**. Templates substitute `{{name}}`, `{{rsvp_link}}` and `{{video}}`; a line containing only `{{video}}` is dropped when the template has no video. With no templates at all the app falls back to the wording it always used, so this is safe to ship ahead of the migration.

**On sending a video:** a WhatsApp click-to-chat link (`wa.me/…?text=`) can only carry text — there is no parameter that attaches a file, and no amount of code changes that. So `{{video}}` puts a *link* in the message, which WhatsApp renders as a preview card. Point it at something that previews well; a YouTube or Drive link is the right thing here.

There used to be a second route, **Send with video**, which fetched the file and handed it to the phone's OS share sheet as a real attachment. It is gone. It only appeared on phones, only with a video set, and only worked against a direct CORS-readable file URL — a YouTube or Drive page can't be fetched — so the link most people would paste was exactly the one it couldn't use. It also lost the pre-addressed chat: the share sheet asks who to send to, so the guest had to be picked by hand, which is the thing the wa.me link exists to avoid. A preview card in an already-addressed message beats an attachment you have to re-address.

`20260911_events_auth_permissions.sql` is the one behind the section above, and it is the only migration so far that **must** be applied before deploying the matching code — the app reads `events`, `event_members` and `my_events()` immediately after sign-in.

What it does, in order: creates `events` / `event_members` / `event_invitations`; adds the tenant column to every data table; moves the wedding already in the project into an event called *Dutta Wedding*, owned by the earliest `family_members` account that has signed in, with every other allowlisted account joining as an admin, so nobody loses access on the day it runs; makes the tenant columns `NOT NULL`; replaces every `is_family_member()` policy with the four per-role policies; and rescopes `rsvp_events()` and `rsvp_room()` so a guest link only ever reaches its own wedding's ceremonies and rooms.

It stops with a clear error rather than doing half the job in two cases: if there is wedding data but no accounts at all (nothing could own it), and — as before — anywhere a statement fails, because the whole file is one transaction.

`20260912_tighten_function_grants.sql` is the follow-up the database linter asked for. Supabase publishes every function in `public` as a REST endpoint and Postgres grants EXECUTE to PUBLIC by default, so the helpers 20260911 added were reachable with the anon key that ships in the browser. Nothing was actually *reachable through* them — each either returns the caller's own role (null when signed out) or checks `auth.uid()` and refuses — but an endpoint that exists only to say no is still an endpoint. It also takes the two trigger functions out of the API entirely, and `is_family_member()`, which no policy calls any more.

One trap worth knowing if you write a revoke of your own: Supabase's default privileges grant EXECUTE to `anon` **by name** as well as to PUBLIC, so `revoke ... from public` on its own changes nothing an anon caller can do. It has to be `from public, anon`. The `rsvp_*` four keep their anon grant on purpose — a signed-out caller holding a token is the entire guest portal.

`20260913_transport_fleet.sql` adds the transport module: eight tables, all event-scoped and behind the
same four per-role policies, plus the dispatch engine and the token-gated functions the guest and driver
pages call. It follows 20260912's rule throughout — `revoke ... from public, anon` first, then grant
only where it's needed, with the guest and driver functions the sole additions to the anon surface.

`20260914_driver_shifts_booking_window.sql` adds driver working hours, derives the guest booking window
from the event instead of hard-coding it, and gives a guest an honest answer about what's free. It also
closes an authorisation hole found while writing it — see below. Everything in it is additive: a driver
with no hours is treated as available around the clock, so the fleet keeps working exactly as before
until someone actually sets a roster.

`20260915_driver_live_position_channel.sql` is one function: `driver_me` now also returns the driver's
`event_id`, so the console can name the Realtime channel the family's map actually listens on. It is
small but it is what makes live tracking work at all — see **Seeing who is on duty** below. Everything
else about the function is unchanged, and the console degrades to 15-second durable pings without it.

Because the return type gains a column, it is a `drop function` then a `create` rather than a
`create or replace` — which drops the grants with it, so the file re-grants `anon` and `authenticated`
afterwards. Applying it a second time is harmless.

`20260916_guest_cancel_en_route.sql` lets a guest cancel after the driver has set off, and — the half
that makes that safe — stops the cancelled trip vanishing off the driver's runsheet without a word. Adds
`rides.cancelled_at`, so the manifest can age a cancellation out instead of showing it for ever.

`20260917_driver_profile_photo.sql` adds `drivers.photo_url` and the driver's own way of setting it —
see **The driver's photo** below for where the image lives and why it is not in Storage. One new
function on the anon surface (`driver_set_photo`, session-gated exactly like every other `driver_*`),
and two widened return types: `driver_me` gains `photo_url`, `rsvp_transport_lookup` gains
`driver_photo_url`. Both of those are a `drop function` then a `create` — a return type cannot gain a
column through `create or replace` — which drops their grants with them, so the file re-grants `anon`
and `authenticated` afterwards. Everything degrades quietly without it: the console says photos are not
switched on for this wedding, and every circle falls back to initials.

`20260918_ride_cancellation_attribution.sql` records **who** called a ride off, and fixes a live bug
while it is in there. Adds `rides.cancelled_by` (`GUEST` / `DRIVER` / `FAMILY` / `SYSTEM`),
`cancelled_by_user_id`, `cancelled_reason`, and `ride_declines` — the record of a driver turning a
trip down, which is deliberately *not* a cancellation. Also `admin_cancel_ride` and
`admin_assign_ride`, replacing two raw updates the Transport tab was making.

**The bug.** The family's cancel was a raw PostgREST update that set `status` and nothing else.
`driver_manifest` keeps a cancelled trip on the runsheet for two hours precisely so it does not
vanish from under a driver already on the road to it — but that window keys on `cancelled_at`, which
that update never wrote. So a ride the family cancelled reached **no driver at all**: exactly the
failure 20260916 fixed for the guest path, still open on ours. A driver halfway to the airport
simply found the job gone.

**Why a trigger, when this repo puts its rules in functions.** `rides_update` is
`to authenticated using can_write_event(...)`, so any editor can PATCH a ride straight through
PostgREST — RLS can refuse a row but it cannot *fill in* a value, and the app itself was doing
exactly that. `rides_stamp_cancellation` is a BEFORE UPDATE trigger that only ever completes a
record somebody else started: every field is a `coalesce`, so `rsvp_ride_cancel` and
`admin_cancel_ride` set their own attribution and pass through untouched, and the function body you
read stays the truth about the documented path. It also clears the attribution if a cancelled ride
is ever put back, so it cannot linger and claim a live trip was called off. Not a new pattern in the
project — 20260911 has two of these, on `room_assignments` and `timeline_events`.

Because the trigger sits under PostgREST, **applying this file fixes the bug on landing**, with no
client deploy and nothing to coordinate.

`rsvp_ride_cancel` had to change in the same file, not later: it runs on the anon path where
`auth.uid()` is null, so without an explicit `'GUEST'` the trigger would have stamped every guest
cancellation `SYSTEM` and the one filter the family actually asked for would have been empty.

Rides cancelled before this migration have `cancelled_by` null. That is on purpose — there is no
honest answer for them, and the admin lists them as *Cancelled — other* rather than guessing.

`ride_declines` gets a **SELECT-only** policy, narrower than the four-verb loop every other
transport table gets from 20260913. Nothing in any interface has business writing a decline: it is a
by-product of the driver console's decline path, which is `SECURITY DEFINER` and bypasses RLS
anyway. Omitting the other three verbs means PostgREST simply refuses them.

`20260919_ride_acceptance.sql` makes a driver *agree* to a trip rather than merely be given one —
see **The acceptance handshake** below. Acceptance is `accepted_at` + `accepted_by_driver_id`, not a
new status, and the migration's own header explains at length why a status would have been a trap.
The load-bearing guard is in `dispatch_ride`: `redispatch_due_rides` sweeps every SCHEDULED ride
inside 90 minutes once a minute while the Transport tab is open, so without an early return for an
accepted ride, every acceptance would be wiped a minute after it was given.

`20260920_ride_decline_and_gate.sql` lets a driver hand a trip back, and turns acceptance into a
gate. It was deliberately held back until the console carrying the Accept button was deployed — a
driver whose phone still had the older bundle would have found "I'm on my way" refusing with no
button to fix it — and applied on an empty board, with no ride `SCHEDULED` or `EN_ROUTE` anywhere,
so there was nothing the new gate could refuse. Keep the rollback to hand if a driver ever reports
being refused: re-create `driver_set_en_route` and `driver_start_trip` without their `accepted`
clauses. `driver_decline_ride` and the `transport_supply` exclusion can stay either way.

`20260921_driver_ride_history.sql` is one function, `driver_ride_history`, behind the console's
History tab. Pure addition, nothing existing touched.

`20260922_web_push.sql` is where a Web Push subscription is kept and the three ways it gets there —
`driver_save_push_subscription` (a driver session), `rsvp_save_push_subscription` (a guest's link
token), `admin_save_push_subscription` (an account plus `can_write_event`). The table has RLS on with
**no policies at all**, so PostgREST refuses every verb and those definer functions are the only way
in; that is stricter than `ride_declines` on purpose, because a push endpoint is a capability rather
than a fact and not even its owner has a reason to read it back. Keyed on `(endpoint, audience)`
rather than on endpoint alone — see **One browser, one subscription** below.

`20260923_ride_push_notify.sql` is the trigger that raises one, plus `push_dispatch`, which reads
its target URL and shared secret from Vault and posts through `pg_net`. **It is applied but inert
until those two secrets exist**, and returns quietly without them. Its whole body sits in a block
that swallows every exception: `pg_net` is asynchronous already, but a null dereference while
building a payload would otherwise abort the ride write that provoked it, and the layer whose job is
to tell people things is not allowed to lose a dispatch.

`20260925_instant_booking_and_ride_queue.sql` turns *no car free* from a refusal into a queue, adds
**book now** alongside **book for later**, and adds `BUS_STAND` to the place types. Three columns on
`rides` (`is_asap`, `queued_at`, `queue_expires_at`) and one new sweep, `expire_stale_rides()`.

Like acceptance in 20260919, **queued is a timestamp rather than a status**, and for the same reason: a
seventh value in the status CHECK would have to be threaded through `dispatch_ride`'s guard, both
±90-minute conflict lists in `transport_supply`, the six-ride cap, `driver_manifest`'s filter,
`rsvp_ride_cancel`'s status list and two colour maps in the app — and exactly one of those is caught by
a type checker. `queued_at` is orthogonal to status, so every one of those predicates keeps its meaning.

`rsvp_ride_request` changes return type from `uuid` to a row (`ride_id`, `status`, `queued`,
`queue_expires_at`), because the form has to say *"you're in the queue until 4am"* on the submit itself
rather than a poll later. It gains `p_asap`, which is **defaulted**, so a browser still running the
previous bundle resolves to the same function with its six named arguments and keeps working.
`rsvp_transport_lookup` gains the three columns, appended last for the same reason.

**Apply the SQL before deploying the code.** With the migration in and the old bundle live, booking
still works exactly as it did; the other way round, `p_asap` has nowhere to go and every booking fails.

**The authorisation hole.** `event_role()` returns `NULL` for someone who is not a member of an event.
`NULL in ('owner', 'admin', 'editor')` is `NULL`, not false — so `can_write_event()` returned `NULL`
for a stranger, `not NULL` is also `NULL`, and every guard written as

```sql
if not public.can_write_event(p_event) then raise exception 'not authorised'; end if;
```

fell straight through. Those guards sit inside `SECURITY DEFINER` functions, which bypass RLS by design,
so **any signed-in account that knew an event's id could call `admin_create_driver`,
`admin_set_driver_pin`, `redispatch_due_rides` and the rest against a wedding that was not theirs.**
Reproduced against a real Postgres before the fix, and confirmed refused after it.

`can_read_event()` was never affected — `is not null` already yields a real boolean, which is why every
read path behaved correctly and this stayed hidden. RLS policies were not affected either: a policy
treats a `NULL` USING clause as false. The exposure was exactly the definer-function guards.
`coalesce(..., false)` on `can_write_event`, `can_admin_event` and `is_event_owner` closes it, and
because those three are re-created every caller is repaired at once — **apply this migration.**

`20260926_rsvp_draft_status.sql` adds the `draft` status described under *Guest RSVP portal*: a default
of `'draft'` on `guests.rsvp_status`, a CHECK giving the column a vocabulary for the first time
(`draft`/`pending`/`confirmed`/`declined`), and a backfill of any `NULL` to `draft`. No function
changes — `rsvp_submit` still writes only `confirmed` or `declined`.

**It deliberately does not rewrite existing `pending` rows.** The database cannot tell which of them
were really sent a link and which are just guests somebody typed in, and guessing goes wrong in both
directions — re-opening a settled invitation, or hiding one that was never sent. Sort the existing list
out by hand once: Guests → *Actions* → *Select rows*, tick everyone nobody has messaged, and bulk-edit
RSVP status to **Draft**.

`20260927_invitation_experience.sql` is behind *The invitation around the form*. It adds the wording,
hero, per-category hero (`jsonb`), music and scroll switch to `events` (https-only checks on every URL,
covered by the existing admin/owner update policy); creates `event_gallery`, `event_quiz_questions`
(a CHECK ties `correct_index` to trivia and keeps it inside the options) and `guest_quiz_answers`
(primary key guest + question, so one answer each; cascades with the guest); gives the first two the
usual four per-role policies and the answers a read-only one; and adds the four `rsvp_*` functions
above with `revoke ... from public, anon` before the anon grant. It can go in before or after the code:
without it the guest page is the plain RSVP it was (each extra fails quietly and is left out) and the
Invitation tab says which file to run. Verified twice over against a scratch Postgres 16: re-running is
a no-op, a guest link can't reach another wedding's gallery or questions, the answer and counts stay
hidden until the guest answers, a second answer doesn't replace the first, and `anon` is refused on all
three tables.

Order doesn't matter much here — the old bundle never writes `draft`, and the new one shows a `NULL`
status as draft whether or not the backfill has run. The one thing to avoid is the new bundle against
the old schema for long: a bulk upload with a typo'd status would still be accepted without the CHECK.

**Applied 2026-09-13.** The live data had 34 `pending`, 5 `confirmed`, no `NULL`s and nothing outside
the vocabulary, so the CHECK went on cleanly with no rejected rows. The manual sort described above is
still outstanding — the 34 `pending` guests are exactly as they were, since the migration doesn't (and
can't) know which of them were actually sent a link. *Resolved 2026-09-26:* the family confirmed every
one of them (33 after later edits) had been sent their link, so all stay `pending` — no sort needed.

`20260928_private_driver_positions.sql` closes a hole in live tracking. The family's map used to hear
drivers on a **public** Broadcast channel, `drivers-live:<event_id>`, that each console sent to from
the phone — and a public channel is open to anyone holding the anon key (in every page) and the event
id (which every driver is given by `driver_me`). That was enough to watch every car in the wedding, or
to put fake ones on the family's map. Now `driver_ping`, which already checks the driver's session,
relays each fix with `realtime.send(..., private => true)`; one SELECT policy on `realtime.messages`
(through `driver_positions_topic_readable`) lets only an account that can read the event listen, and
there is no INSERT policy, so no browser can send on it at all. The console no longer broadcasts and
pings every 5 seconds instead of 15. Apply the SQL before deploying the code: old bundles keep working
in between, the map falling back to its 20-second poll. Verified after applying: a member reads their
own wedding's topic, not another's; a junk topic and a signed-out caller are refused; `anon` cannot
execute the helper.

`20260929_db_housekeeping.sql` is what the database advisors asked for, plus one leak that nothing
reported. It indexes the 17 foreign keys that had none (what an index there really buys is the delete
on the other side — removing a vehicle or a guest no longer scans every table that points at it), and
rewrites `event_members_delete` and `event_invitations_read` so `auth.uid()` / `auth.jwt()` are read
once per statement instead of once per row — same logic otherwise. The leak: `/api/push` hands back
the endpoints the push service says are dead (the app was uninstalled, permission revoked), but the
route has no database access by design and `pg_net` is fire-and-forget, so nothing ever read that
answer and dead subscriptions were posted to on every ride change for ever. `push_prune_gone()` reads
the `gone` lists out of `net._http_response` (kept six hours) and deletes those rows; the
`wcd-prune-push` cron job runs it every 30 minutes. It is granted to nobody. Two advisor items are left
on purpose: `pg_net` stays in `public` (it isn't relocatable, so moving it means dropping it from under
the live push trigger to silence a lint), and `room_blocks_archived_20260901` stays until the nightly
backup has a copy of it.

`20260930_rsvp_reminders.sql` adds three columns to `guests` for *Chasing replies*: `invite_sent_at`,
`last_reminded_at` and `reminder_count` (with a CHECK that it isn't negative). They're written through the
existing `guests_update` policy, so no new policy or function; and no guest-facing function returns them —
checked against every function `anon` can execute. **Apply it before deploying the code:** the new bundle
writes `invite_sent_at` when it moves a guest off draft, and that write fails without the column.

`20261001_unaccepted_trip_escalation.sql` turns *a driver hasn't accepted* into a push (see **What it will
not do** above for the rule). Two columns on `rides` — `accept_escalated_at` and `accept_escalated_driver_id`
— record that a ride was raised and for which driver; `escalate_unaccepted_rides()` finds the overdue ones,
at most twenty a pass, pushes the family and the driver through the existing `push_jobs_*` helpers, and
stamps the ride *before* dispatching, so a failed post can't raise it again every minute. It is granted to
nobody; the `wcd-escalate-unaccepted` cron job runs it every minute. No code change goes with it, so it can
be applied at any time. Verified after applying, against a rolled-back fixture: an assignment ten minutes old is
raised once and a second pass does nothing; a pickup within the hour is raised at once; an accepted trip
never is; and reassigning re-stamps `assigned_at`, so the new driver gets their own five minutes before
being raised in turn.

`20261002_hotel_arrivals.sql` is behind **Hotel arrivals**. Three columns on `hotels`: `arrivals_token`
(unique, unguessable), `arrivals_seen_at` and `arrivals_seen_fingerprint`. Four functions:
`hotel_arrivals_list(hotel)` builds the list and is granted to nobody; `hotel_arrivals(token)` is the
hotel's page — **the one new function on the anon surface** — resolving exactly one hotel from the token,
returning that list plus the hotel's and wedding's names, and stamping what was seen;
`admin_hotel_arrivals(hotel)` is the deck's preview behind `can_read_event`; and
`admin_rotate_hotel_arrivals_link(hotel)` issues a new token behind `can_write_event`. Apply it before
deploying the code; without it the Rooms tab says which file to run and the hotel page says the link
isn't in use. Audited after applying: `anon` can execute exactly one more function than before
(`hotel_arrivals`); signed out, it returns only the hotel's list and no phone number, while the list
builder and the deck's function refuse; a signed-in non-member is refused; opening the link reads as
*seen* until a room changes; and a new link makes the old one return nothing.

`20261003_shared_rooms_by_night.sql` drops `room_assignments_slot_unique`, the index that allowed one
occupant per room per night. In its place is `room_assignments_check_beds()`, a trigger that refuses a row
taking a room over `room_capacity` on any night it covers, a night outside its booking, or a room number
past `rooms_booked`. It locks the booking row first, so two editors can't both take the last bed. It also
adds `room_assignments.reserved_for` (`'bride'` | `'groom'`, with no guest or party). Existing rows are
untouched. Applied 2026-10-28, with the old index confirmed gone, the trigger and function not executable by
`anon` or `authenticated`, and all 15 existing assignments intact. The Supabase security and performance
advisors showed nothing new from it; the new `room_assignments_booking_slot_idx` is reported as unused,
which is expected until the table grows. Before the migration the deck refused a shared room or a hold for
the couple with a message naming this file.

**On the time zone.** 20260913 wrote `Asia/Calcutta`. That is a deprecated backward-compatibility link,
and a trimmed `tzdata` build can omit it entirely — at which point Postgres raises *time zone not
recognized* at run time rather than at deploy time, taking dispatch and every ride request down with it.
20260914 uses the canonical `Asia/Kolkata` throughout and replaces both of 20260913's users of the old
spelling, so nothing is left depending on the link.

Distances use plain trigonometry (`haversine_meters`) rather than PostGIS or `earthdistance`, so there
is no extension to install beyond `pgcrypto`, which the project already has. Note that `pgcrypto` lives
in the `extensions` schema on Supabase, so every function calling `crypt()` sets
`search_path = public, extensions, pg_temp` — omit that and driver sign-in fails with "function crypt
does not exist".

Two things worth knowing afterwards:

- **Guest ids are now generated.** They used to be counted off whatever the browser had loaded (`g001`, `g002`), which two events would both collide on. New rows get a uuid, existing rows keep the id they have, and nothing in the app displays one.
- **Ceremony slugs are still globally unique**, because `timeline_events.event_id` is the primary key and `guests.events_invited` stores it directly. Two weddings therefore cannot both own `sangeet`; when a slug is taken the Events tab saves the next free suffix (`sangeet-2`) and says so. Changing this properly means a composite key and a rewrite of `events_invited`, which is not worth it for the number of weddings this project will ever hold.

## Transport, fleet and live tracking

The **Transport** tab runs the cars. Guests book their own airport, station or bus-stand pickup from
their invitation, a driver is assigned automatically, and the family watches it happen on a map.

### Where the money goes

A hired car is a `fleet_vehicles` row linked to a **Transport** vendor, exactly the way a stay is a
`room_bookings` row linked to an accommodation vendor. Cost is tracked on the vendor, so the Overview
payments table picks up Transport spend with no changes — the per-vehicle `total_cost` / `amount_paid`
are the breakdown, not a second copy of the total. A vehicle with no vendor is flagged in the Fleet
table, because its cost would otherwise be counted nowhere.

### Auto-dispatch

`dispatch_ride()` picks the nearest available, un-booked driver: active, **on shift at that hour**, has
a vehicle whose hire dates and daily hours cover the trip and whose seat count fits the party, and no
other live ride overlapping this one. Overlap uses each ride's `est_duration_minutes` (see *Planned
rides* below); a ride without one counts as 90 minutes, which is exactly the old ±90 rule. Candidates rank by GPS distance to the pickup when their fix is under
10 minutes old, and by fewest rides that day when it isn't.

Those rules live in one place — `transport_supply(event, when, party, pickup, exclude_ride)` — rather
than inline in the dispatcher. That is what lets the guest's form ask the same question the dispatcher
will answer, instead of showing "finding a driver" for a slot that was never going to fill.

That second rule matters more than it looks. A ride booked three weeks out has no meaningful fix behind
it, so "nearest" would be noise — those bookings are spread by load instead, and `redispatch_due_rides()`
re-runs the choice once a trip comes within 90 minutes, which is when proximity starts to mean
something. The Transport tab calls it on open and every 60 seconds while it stays open. When nobody is
free the ride sits in the **dispatch queue** rather than silently vanishing, and you can assign by hand
from there — see *When there is no car* and *Giving up after 24 hours* below for what the guest is told
meanwhile and when the request is given up on.

Dispatch is serialised by a Postgres advisory lock, so two guests booking at the same moment can't both
be handed the same driver.

### Editing and duplicating a ride

Every ride's menu has **Edit ride** (while it hasn't started) and **Duplicate ride** (any ride, done or
cancelled included), for owners, admins, editors and fleet coordinators. Both open the planner filled in
from the ride. The ride's details window (tap it on the Timeline) has the same two buttons.

**Exports.** *Actions → Export rides (CSV)* on Rides writes what the list shows: the status filter and
search applied, every page. Each row has the IST date and time in separate columns, the guests (all of
them, `;`-separated) and their phone numbers in the same order (`—` where a guest has none), the places, whether it was dispatched automatically or by hand, the car, the driver
and their phone, the status with who cancelled and why, and the distance and time of a finished trip.
*Actions → Export places (CSV)* on Places writes every pickup and drop-off point with its type,
coordinates, radius and a map link. Both are open to everyone who can see the tab, as the fleet
export is. Everyone who can see the tab can already read guests' numbers in the deck, so the rides file
gives them nothing new, but a downloaded file outlives the deck's access rules, so share it with care.

- **Edit** (migration 20261028, `admin_update_ride`) changes the places, time, length, type, people,
  flight/train and guests. Who drives it is still changed from the menu. A ride booked by hand keeps its
  car, which has to suit the new time and party; the ride follows whoever drives that car then. An
  auto-dispatched ride keeps its driver if they still can, and otherwise goes back to dispatch at the new
  time. Guests who stay keep their PIN. Changing the time or a place tells the guests, and the driver
  confirms the trip again. A driver taken off and guests taken off are told too.
- **Duplicate** plans a new ride with the same route, guests, people, length, type and flight/train,
  dispatched the same way. The time and the car are chosen again: the original holds both at its own
  time.

### Booking a car by hand

A ride the family plans can skip auto-dispatch (migration 20261025, `rides.dispatch_mode`). In **Plan a
ride**, choose **Book a car by hand** and pick a car instead of a driver. On an existing ride, use **Book
a car by hand** or **Change car** from its menu. Only free cars are listed: enough seats, hired and
available at that hour, and not held by another live ride overlapping this one. A line under the box says
how many were left out and why (*2 booked then, 1 not hired then*). `admin_assign_vehicle` makes the same
checks again, so a stale tab can't double-book.

- **The driver follows the car.** The ride goes to whichever active driver is attached to that car, on
  shift first and then the longest-serving (`car_driver_for`). That driver gets it in their console and
  accepts it as usual. Attach a driver to the car later, or move one off it, and the car's upcoming
  manual rides follow (`drivers_follow_car_trg`).
- **A car with nobody driving it in the app** still holds the booking. The guest sees the car, its plate
  and their PIN, with *Driver to be confirmed*. Nobody can start or end it from the console, so the
  family uses **Mark done** (`admin_complete_ride`).
- **Auto-dispatch never touches a manual ride.** `dispatch_ride` returns early for it, it is never
  queued, and the 24-hour queue expiry skips it. A manual ride whose car was taken off, or whose car was
  deleted, waits under *Needs a car* in the dispatch queue. **Back to auto-dispatch** hands it back.
- **One car is one car.** `transport_supply` now also refuses a driver whose car is held by an
  overlapping ride, so auto-dispatch can't hand a car booked by hand to someone else at the same time.

### Duplicating cars, rate contracts and hours

Cars are usually hired in batches, before anyone knows the registration numbers. The **Duplicate** icon
on a Fleet row copies the car 1–20 times — vendor, seats, hire dates, rate, extras and hours — with the
plate left empty and shown as an amber **TBA** pill. The plate is unique per wedding only once it is
filled in (`fleet_vehicles_plate_key` is a partial index that ignores empty plates), so duplicating
never trips over it. Payments are not copied.

Each car carries its contract (20261007): **Fixed** is an amount per day or for the whole hire;
**Hours + km** is a daily base covering `pkg_hours` / `pkg_km`, with `extra_hour_rate` / `extra_km_rate`
beyond. `extra_charges` lists the rest — driver bata, night charge, tolls, parking, permit — each per
day, per trip, once, or at actuals. The form shows an estimate from `estimateHireCost` in
`lib/transport.ts`; `total_cost` stays the agreed figure and is what rolls up.

`avail_from` / `avail_to` are the car's daily hours in Kolkata time (both empty is 24h; an end before
the start runs overnight, like a driver shift). Dispatch respects them through
`vehicle_available_at()`.

### Planned rides and the timeline

**Plan ride** (Rides tab, or tapping an empty slot on the Timeline) lets the family raise a pickup,
drop or transfer for named guests at a set time, with an optional return leg. It calls
`admin_create_ride()`, which writes the ride, gives every guest their own PIN (the driver still needs
one to start the trip, so at least one guest is required), and either pins the chosen driver or hands
the ride to dispatch. The driver picker ranks drivers free → small car → busy → off for that slot.
A driver who is busy then, or whose car is, can't be picked. The same goes for *Assign by hand*.

Every ride now has `est_duration_minutes`: given by the planner, or filled on insert by the
`rides_estimate_duration` trigger from the straight-line distance × 1.4 at 30 km/h plus 15 minutes for
loading (`estimate_ride_minutes()`; `estimateRideMinutes` in `lib/transport.ts` is its twin).

The **Timeline** sub-tab shows one day per car: rides as bars as long as their estimate, coloured by
status, with the kind's icon; hatching where the car or its driver is off; a red outline where two rides
on one car overlap; and unassigned requests in a Queue lane on top. A ride appears in one lane only: one
booked by hand onto a car with no driver yet sits on that car's lane, not in the Queue, because the car
is already taken for it. It lists only the cars hired that
day (`isHiredOn`), the freest first. A car's free time is the hours it and its driver are available,
less the hours already booked, and the lane label shows it (*3.5h free*, *fully booked*). A car outside
its hire dates that still has a ride on the day stays, marked *not hired*, at the bottom, so the ride
isn't hidden. The legend says how many cars are hidden.

### No double bookings

Two rules hold for every way a ride is written: the planner, a pinned or hand-assigned driver, a car
booked by hand, auto-dispatch, and the guest's own booking (migration 20261026).

- **One car, one trip at a time.** A ride holding a car (booked, on the way, or under way) can't
  overlap another ride holding the same car (`rides_guard_car_overlap_trg`). It's checked when a ride
  gets a car, changes time or length, or is brought back from cancelled.
- **One guest, one ride at a time.** A guest can't be on two live rides with overlapping times, queued
  requests included, in the same car or different ones (`ride_guests_guard_overlap_trg` when a guest is
  put on a ride, `rides_guard_guest_overlap_trg` when a live ride moves). A large party can still be
  split across cars travelling together, as long as each person is in only one. An ASAP request that
  dispatch rolls forward to "now" isn't re-checked.

Each ride lasts its `est_duration_minutes`, or 90 when unset, the same window dispatch uses. Touching
ends don't clash. Refusals are plain sentences the deck shows as they are, for example *Innova (WB 1234)
is already booked 10:30–11:15 on 10 Dec for Asha Rao. A car can only do one trip at a time — pick
another car or another time.* Each carries a hint (`RIDE_CAR_OVERLAP` or `RIDE_GUEST_OVERLAP`), and
`friendlyRideError()` uses it to reword the guest one for the guest page: *You already have a cab booked
for 10:30–11:15 on 10 Dec. Cancel that one first, or choose a time after it ends.* The planner catches
the same clashes before saving: a guest already travelling then, or a return leg that starts before the
outbound ends.

The dispatch sweeps now try each ride on its own, so one refused ride never stops the rest.

### Drivers

Admin creates the driver and their 4-digit PIN; there is no self-registration. Each driver gets a
personal link, `/drive/<driver_token>`, which they bookmark on their phone. **Send the link and the PIN
separately** — the row menu has *Send link on WhatsApp* and *Send PIN separately* as two actions for
exactly that reason. Five wrong PINs lock that driver's console for 15 minutes. "Issue a new link"
rotates the token and kills the old one immediately.

The row menu also opens the driver's page directly, so you can see what they see before sending it.
Three things used to make that harder than it should have been:

- **Nothing opened the page.** The menu had *Copy driver link* and no way to open it, unlike the guest
  rows, which have had *Preview their RSVP page* all along.
- **WhatsApp vanished without a phone number.** The action was hidden whenever `toWhatsAppDigits`
  returned null — no number on file, or one it couldn't parse — which reads as a broken feature rather
  than as missing data. It is now always offered: with no usable number it opens WhatsApp on its contact
  picker with the message already written, which is what `wa.me` does with an empty number.
- **The link pointed wherever the deck happened to be running.** `window.location.origin` on localhost
  or a Vercel preview URL produces a link the driver cannot reach. Set `NEXT_PUBLIC_SITE_URL` to the real
  domain and every shared link — driver and guest — uses it regardless of where the deck is open.

A driver opening a retired link used to see the PIN pad and no explanation, so a rotated link and a
forgotten PIN looked identical from their side. `driver_link_check(token)` now resolves the link before
any PIN is typed: the console greets them by name and shows their car, or says plainly that the link has
been replaced or that they have been taken off duty. It returns the driver's own name and vehicle and
nothing else.

The console shows their runsheet, hands off to Google Maps for turn-by-turn, holds a Screen Wake Lock
while a trip is running, and reports its position every 5 seconds through `driver_ping`: a durable
upsert into `driver_locations`, which the database also relays on a **private** Realtime channel so the
admin map moves in near real time (see `20260928`). The phone never broadcasts itself. The map also
polls every 20 seconds, so it still works if Realtime is off. Route points queue in
`localStorage` when the phone loses signal and flush when it comes back, which is why the trip distance
is computed from the trail on the server rather than trusted from the device.

### The driver's photo

A guest at arrivals is told a name, a car and a plate, and then has to work out which of forty identical
white sedans is theirs. The PIN handshake settles who gets *in* the car, but only after they have already
walked up to a stranger. The photograph is the piece that was missing from the front of that exchange.

The driver takes it themselves, in **Profile** on their own console — `capture="user"` opens the front
camera straight away on a phone and falls back to a file picker on a laptop. It is theirs to change or
remove at any time, and nobody else can set it.

**Where the image lives.** Not in Supabase Storage. The driver console holds no Supabase session at all
— it is PIN-gated through `SECURITY DEFINER` functions on the anon key — so an upload would mean either
a publicly writable bucket or a second auth path for one photograph. Instead `lib/photo.ts` centre-crops
and downscales the capture to a 320px square JPEG on the device and `driver_set_photo` stores the result
as a `data:` URL on `drivers.photo_url`: twenty-odd kilobytes, no bucket, no policies, and it travels
with the row through the three functions that already carry everything else. The full-size original never
leaves the phone. The column also accepts an ordinary `https` link, so a family that would rather host
the images elsewhere can paste one in and nothing changes.

Two guards, both server-side because the client is not the authority: 200 000 characters (about 150 KB)
and a format check that accepts only `data:image/png|jpeg|webp;base64,…` or `https://…` — an SVG
carrying script and a `javascript:` URL are both refused rather than stored and later rendered into
three different pages.

Who sees it: the driver, behind their PIN; a guest, but only on a ride of their own that this driver is
assigned to (`rsvp_transport_lookup` is still reached solely through the guest's own token); and the
family, who can already read the whole `drivers` table under RLS, in the Drivers table.

### The acceptance handshake

`SCHEDULED` has only ever meant "the dispatcher picked you". It has never meant "you know about it",
and a driver whose phone is face-down in a pocket looks exactly like one already driving to the
airport — the family finds out which when the guest telephones from arrivals.

So a driver now taps **Accept**. Until they do, their console chimes every twenty seconds, the
family's dispatch queue shows "hasn't accepted", and En route and Start trip both refuse. The guest reads "Driver confirmed" rather than just a name.

**Acceptance is a timestamp, not a status.** `accepted_at` with `accepted_by_driver_id` beside it,
read everywhere as *stamped **and** still the same driver* — so a reassignment that failed to clear
the timestamp reads as **not** accepted, which is the safe direction. An `ACCEPTED` status value
would instead have had to be threaded through `dispatch_ride`, both ±90-minute conflict lists in
`transport_supply`, `rsvp_ride_request`'s cap, `driver_manifest`'s filter, `rsvp_ride_cancel` and two
colour maps — of which exactly one is caught by a type checker.

**Nothing automatic breaks an acceptance.** `dispatch_ride` returns early on an accepted ride and
`redispatch_due_rides` skips them, because that sweep runs once a minute from the open Transport tab
and would otherwise un-accept a three o'clock pickup at one minute past, for ever.

### Handing a trip back

One action, two situations: turning a trip down before accepting, and giving it up afterwards. The
server records which it was (`DECLINE` or `DROP` in `ride_declines`) from whether it had been
accepted, and the effect is the same either way — the ride is released, auto-dispatch looks again,
and the drop stays on the record.

**A decline never cancels.** `rsvp_transport_lookup` hides cancelled rides, so cancelling here would
make the guest's own booking vanish from their invitation while the family still saw it. It goes to
`PENDING_DISPATCH`, which the dispatch queue already watches, and the guest is told a new car is
being found.

**A declined ride is never handed straight back.** `transport_supply` excludes a driver from the
specific ride they declined — scoped to the ride, never to the driver, so refusing one 3 a.m.
airport run doesn't take somebody out of the pool for everything else. Without it, dispatch's
deterministic ranking picks the same person on the very next pass and the two trade the ride until
one gives up.

If nobody else is free the ride sits in the family's queue and the driver is told so plainly, rather
than being left to assume someone picked it up.

### Who cancelled, and who dropped out

The Rides tab has a **Show** filter with live counts: All, Live, Awaiting acceptance, Completed,
Cancelled by guest / by us / other, and **Driver dropped out**.

That last one is deliberately orthogonal to the rest — it spans every status, including COMPLETED,
because a driver's drop re-dispatches rather than cancelling. A "Cancelled — driver" bucket would be
structurally almost always empty, which would teach the family that drivers never drop out; the
opposite of the truth. Declines also show on the row itself, so a ride refused twice and then
completed reads as the successful trip with a story that it is.

Rides cancelled before 20260918 have no attribution and no honest answer, so they list under
**other** rather than being backfilled with a guess.

### Seeing who is on duty

The Live view answers two questions that used to be tangled together: **who can be sent a ride**, and
**where they are**. They are not the same question, and a map alone can only ever answer the second.

**On duty** is the roster's answer, not the `is_active` flag: a driver on the fleet but outside their
rostered hours cannot be dispatched, so counting them as on duty over-promised by exactly the drivers
the map then failed to show. `lib/transport.ts` mirrors `driver_on_duty()` — including the rule that a
driver with no hours at all is available around the clock — so the board and the dispatcher never
disagree about who is driving. The Drivers table says the same three things: **on duty**, **off shift**,
**stood down**.

Under the map, **On duty now** lists every driver the dispatcher could send a ride to *right now*,
whether or not their phone is reporting. A driver who has never opened their link has no position and
cannot be a pin — there is nowhere honest to draw them — so they are on the board instead, with a
**Send link** button, and a banner counts them. That was the whole complaint the board exists to
answer: drivers on duty, and an empty map.

Pins now include a driver whose fix has gone stale, drawn muted and labelled *last seen*, rather than
being dropped from the map entirely; a stale fix keeps its coordinates but loses its heading arrow,
which otherwise reads as live movement in a direction the car took some time ago. Green is on a trip,
red free and reporting, amber on the road outside their hours, grey gone quiet. **Locate** on a board
row centres the map on that driver.

**Three bugs kept the map empty even when a driver was on the road.** Worth knowing, because each one
hid the next:

1. Both reporting timers in the driver console — the 15-second `driver_ping` and the 3-second broadcast
   — listed the current GPS fix in their effect dependencies, so each new fix tore the interval down and
   started it again. `watchPosition` fires far more often than either interval, so **while the car was
   actually moving neither timer ever reached its tick**. A parked driver reported; a driving one did
   not. The fix is a ref: the timers are stable and read the latest fix when they fire, plus one ping
   the moment the first fix arrives so a driver appears as soon as they open the page.
2. The console broadcast on a channel named `drivers-live`; the map listens on `drivers-live:<event_id>`.
   Every send went nowhere. `driver_me` now returns the event id (migration `20260915`), which is what
   the console was missing to name the channel — and naming it per event is also what keeps one wedding
   from listening to another's cars.
3. `fitBounds` was being called on a container Leaflet still measured as 0×0, because the map is created
   inside a tab that is often mid-layout. Fitting bounds into no pixels asks for the zoom at which a few
   kilometres fit into nothing, which is the whole subcontinent — and the fit was recorded as done, so
   the view never recovered. It now waits for a real size and retries from a `ResizeObserver`.

### Working hours

`driver_shifts` holds one row per driver per day: a start time, an end time and an optional note. An end
time **before** the start is an overnight shift that finishes the following morning (22:00 → 02:00); a
full day is 00:00 → 24:00. One row per driver per day, enforced by a unique index — a split day is
entered as the outer hours with the break as a note.

**A driver with no shift rows at all is available around the clock.** That is deliberate: it keeps the
feature additive, so every driver already in the database carries on exactly as before until someone
gives them hours, and only then do the hours start to bite. `driver_on_duty(driver, when)` is the single
predicate; dispatch, the guest's availability card and the guest's booking validation all go through it.

Set them under Transport → **Shifts**: pick a driver (or all active drivers), a run of dates and the
hours, and it writes one row per day. Re-applying different hours over the same range updates them. The
roster grid below shows the whole window at a glance; clicking a cell clears that day. The driver sees
their own hours at the top of their console, along with the next few days, so they aren't ringing you to
ask.

### Can the family actually see me?

The driver console's status line used to say **Online**, which is `navigator.onLine` and nothing more —
it is true of a phone with location switched off, a phone whose session expired, and a phone reporting
perfectly. Meanwhile the guest page showed a spinner reading *Waiting for your driver's location…*
for ever, which reads as a page that is broken rather than a phone that is not sharing.

Neither end could tell the difference, so both now say it plainly:

- The console carries a second line under Online: **Sharing your location · 6:28 pm** once a ping has
  actually landed, **Location not shared yet** when there is a fix but nothing has reached the database,
  and **Waiting for GPS** when there is no fix at all. A ping that fails raises a banner with the reason.
- The guest sees *"Ramu hasn't shared a live location yet — their phone may not have location switched
  on"* instead of a spinner, and a **Directions to your cab** link once there is a position to open.

The console's `driver_ping` result used to be dropped on the floor, so a failing ping and a working one
looked identical from inside the app. It is now checked: a transport error surfaces its message, and the
function returning `false` — which is what an expired session looks like — tells the driver to open
their link again.

### What the Travel & cab tab is for

It is the out-of-station guest's own transport desk, and the tab now says so in as many words at the
top of itself. Anyone holding a link has been *given* that link, and the thing a page handed to a
stranger most needs to do is explain what it is — particularly this one, whose readers are most often
reading it one-handed at four in the morning beside a baggage belt.

What it says, in order: this is for guests travelling in; a wedding car will collect you from the
**airport, the railway station or the bus stand** and take you to your hotel or the venue; the same
for the journey home and for any hop between two of the approved places; there is nothing to pay. A
collapsed *Where we can take you* list names the approved places outright, grouped by kind —
"approved places" on its own is a rule the guest cannot check, and this is the same rule they can
read. Under it, three lines on how the thing behaves: now or later, what happens when nothing is
free, and what they will be shown about their driver.

The three behaviour lines are rendered only while booking is open. A page that explains at length how
to do something it will not let you do is worse than one that says nothing; a guest who kept their tab
because they already have a car coming gets the description and the car, not the instructions.

**Bus stands are a place type** as of `20260925`, sorted with the airport and the stations at the top
of the pickup list rather than under the hotels with the unsorted remainder. No coordinates are
seeded for one — `seed_transport_locations` only claims to know where Kolkata's airport and its three
big stations are, and a geofence dropped on a guessed spot breaks trip start and end for everyone who
uses it. Add yours from **Transport → Places** with coordinates off the map.

### Now, or later

Two buttons at the top of the booking form, not a convention about leaving the time blank:

- **Right now** — the first car that comes free. `p_asap` is sent and `scheduled_time` is set from the
  **server's** clock. This matters more than it sounds: the guest most likely to want a car this
  second is the one who has just stepped off a fourteen-hour flight, whose handset's idea of the time
  is frequently wrong and occasionally in the wrong country. The ride carries `is_asap`, so the
  dispatch board says *asked for a car now* and the rides table marks it **ASAP**, rather than the
  family having to infer it from a scheduled time that happens to be close to the created time.
- **Book for later** — the datetime picker, in Kolkata wall-clock, exactly as before.

**An ASAP request that ends up queued rolls its own clock forward.** `dispatch_ride` moves
`scheduled_time` up to `now()` on each attempt while such a ride is still waiting, because
`transport_supply` asks `driver_on_duty(driver, scheduled_time)` — so a request queued at four in the
morning would otherwise still be hunting for drivers rostered at four when it is nine o'clock, and the
whole morning shift would be invisible to it. **Only ASAP rides.** A guest who booked eleven and is
still waiting at one has a request we are failing, not a request that now means one o'clock, and
quietly rewriting what they asked for is worse than failing it. The 24-hour deadline does not move
either way: it runs from `queued_at`, which is pinned.

### When there is no car: the queue

A request we cannot serve is no longer refused. It is created `PENDING_DISPATCH` with `queued_at`
stamped, it appears in the family's **dispatch queue**, `redispatch_due_rides()` retries it every
minute the Transport tab is open, and the guest is told plainly that they are waiting and until when.

This is a deliberate reversal. Until `20260925`, `rsvp_ride_request` checked supply up front and raised
one of four exceptions — no car that day, everything booked within 90 minutes, the biggest car too
small, nobody rostered at that hour. Every one of those described something a queue answers better: the
guest was being told to come back and try a different hour for a car the family could simply hire or
assign by hand. Being told *no* by a web page at four in the morning is not better than being told
*we're looking*.

**The form still warns.** `transport_nearby_drivers` is unchanged and the card still says when nothing
is free — but it now reads *"you can still book, the request joins the queue"*, and the Book button is
no longer disabled. It changes its label instead: **Send a car now**, **Book my cab**, or **Join the
queue**. Turning a rejection into a warning is the whole change; the guest keeps the information and
loses the dead end.

**What still refuses,** because waiting cannot fix any of it: booking not open for the wedding, the
same point as pickup and drop-off, a point belonging to another wedding, a time in the past (with
fifteen minutes of slack for a phone's own opinion of the clock), more than a year out, and the
six-open-rides cap.

### Giving up after 24 hours

`expire_stale_rides()` cancels two kinds of stuck ride, as `SYSTEM`, each with its own reason on the
record:

1. **A request that waited the full window.** `queued_at + ride_queue_ttl()` — 24 hours, defined in one
   place so the sweep, the stamp and the sentence the guest reads cannot disagree about the number.
   The guest is pushed *"We couldn't find you a car"*, and the family *"A cab request expired
   unserved"*, because they are the ones who can still put it right with a telephone call.
2. **A trip nobody ever ended.** Any ride still `SCHEDULED`, `EN_ROUTE` or `IN_PROGRESS` more than 24
   hours after `coalesce(start_time, scheduled_time)`. A driver who forgets to tap *End trip* otherwise
   leaves a ride in progress for ever, on their own runsheet and on the board.

The clock is stamped by the `rides_stamp_lifecycle` trigger rather than by each writer, so no path can
forget it — including the Transport tab's raw `UPDATE` through the `rides_update` policy, and
`admin_assign_ride(ride, null)`, which hands a trip back to auto-dispatch and must re-queue it. The
rule is **the earlier of the two stamps wins**: `redispatch_due_rides` re-writes every queued ride once
a minute, so a trigger that let a writer move the stamp *forward* would push the deadline out of reach
once a minute and make the request immortal. A queued ride that is then cancelled keeps `queued_at`, so
the record still shows how long it waited.

**Cron is a bonus, never the only heartbeat.** The migration creates `pg_cron` and schedules the sweep
every 15 minutes *if the extension can be had* — on the live project it could, and
`wcd-expire-stale-rides` runs, every minute since 20261029 — inside its own exception block so a project whose role cannot create
extensions still applies the file (it says so with a `NOTICE`). Either way the sweep also runs from
three paths that are already polled:

| Path | Cadence | Expires | Re-dispatches |
| --- | --- | --- | --- |
| `transport_housekeeping` (pg_cron) | every minute (every 15 min before 20261029), where available | everything | queued requests, 20 at a time |
| `redispatch_due_rides` | every 60s while Transport is open | the family's own wedding | that wedding |
| `transport_booking_window` | every 120s while any invitation is open | that guest's wedding | **that guest's own rides only** |
| `rsvp_ride_request` | every booking | that guest's wedding | the new ride |

The third row is the one that matters, and it does two jobs rather than one. It is the only heartbeat
that exists with nobody in the family having a browser open — and the guest waiting on a queued car at
the airport is the one person guaranteed to be awake and refreshing. So their own poll both expires
what has run out of time and **retries their own waiting requests**, which is what makes the queue
work at all on a project with no `pg_cron` and nobody watching a screen.

It re-dispatches *their own rides only*, capped at the six-ride limit. This runs on the anon path, and
a poll that re-dispatched the whole wedding would let one open invitation drive the fleet.

It is why `transport_booking_window` is `VOLATILE` rather than `STABLE` — a `STABLE` function cannot
write — and the sweep sits *before* its `booking_enabled` early return, because a request queued before
the family closed booking still has to time out.

`dispatch_queued_rides` is bounded at the twenty oldest per pass, so a poll can never turn into a long
transaction however badly a fleet has been set up. It and `transport_housekeeping` are internal: never
granted, reached only from the definer functions above and from the scheduled job.

### When a guest can book

It is one switch — **Events → What guests can do → Book a cab** — and it lives on the wedding as
`events.transport_booking_enabled` (migration `20260924`).

On, and a guest who has said they're coming gets the **Travel & cab** tab on their invitation and may
ask for a car on any day. Off, and the tab is not there. The switch is guest-facing only: whatever it
is set to, the family can still raise a ride by hand on the dispatch board, because somebody telephoning
the house is not a booking form.

**Switching it off doesn't strand anyone.** A guest who already has a car coming keeps the tab, the
ride, their PIN, the driver's number and the live map — what they lose is the form. Only a guest with
no ride at all loses the tab outright.

Before `20260924` this was arithmetic instead of a switch, and none of it was visible from the guest's
side: the day had to fall inside a window derived from the ceremony dates (or hand-pinned), *and* that
day had to carry a hired car with a rostered driver. A family who had set none of it wondered aloud why
nobody could book a cab. The date half of that is gone.

**The car half is gone too, as of `20260925`.** `rsvp_ride_request` used to refuse a booking it could
not serve and say which of four things was wrong — no car on the road that day, everything booked
within 90 minutes, the biggest car too small, nobody rostered at that hour. All four are now the
**queue** instead: see *When there is no car* above. The form still shows the same four facts as
warnings, so the guest can re-pick a slot that would get them a car straight away, but none of them
stops the booking.

It still refuses a time in the past (with fifteen minutes of slack for a phone's own opinion of the
clock) and anything more than a year out — both of which the old window used to rule out by accident.

`transport_booking_window(token)` tells the guest's form all of it: whether booking is on at all, the
range the date picker should allow (today in Kolkata, out to a year) and the exact days we have a car
on the road, so the form can warn before the submit rather than after it.

**Backfill and ordering.** The migration defaults the flag to `false`, then switches it on, once and
only on the way in, for any event that already has an active driver with a vehicle — so a wedding that
was serving cabs keeps serving them, and an empty one starts off. Re-running the file never re-enables
an event you have deliberately switched off. Apply the SQL before deploying the code: with the migration
in place and the old bundle still live, booking still works; the other way round, `transport_booking_window`
returns no `booking_enabled` and the tab keeps its pre-switch behaviour.

**What the date window does now.** Nothing a guest sees. `event_transport_window`,
`admin_set_transport_window` and the three `transport_window_*` columns still derive their span from the
ceremony dates on `timeline_events` (± `events.transport_buffer_days`, falling back to `wedding_date`,
then the fleet's hire dates) — and it is now only the span the roster grid on Transport → Shifts lays
out and counts its coverage over. Planning, not gating.

### Cars available nearby

Once a guest picks a pickup point and a time, the form asks `transport_nearby_drivers(token, pickup,
when, party)` and shows what's free: how many cars, the nearest one, a rough ETA and the models.

It is deliberately an **aggregate**. It returns no driver id, name or phone, no coordinates, and rounds
the distance into half-kilometre buckets with a 0.5 km floor — the guest learns "one is close", not
where a driver is. Live positions stay behind `ride_driver_position`, which still answers only while
that guest's own ride is under way. The ETA assumes 25 km/h, a realistic Kolkata average, with a
five-minute floor so the card never promises the impossible.

### Calling the car off

A guest can cancel while the ride is `PENDING_DISPATCH`, `SCHEDULED` or `EN_ROUTE` — the first of
those covers a request still waiting in the queue, where the button reads *Cancel this request*. That last one is the
one that matters: a delayed flight or a lift from someone else almost always turns up *after* the driver
has tapped "I'm on my way", and until 20260916 the button simply disappeared at that point, leaving the
telephone as the only option.

`IN_PROGRESS` is deliberately not cancellable from either end of the guest page. The PIN handshake has
happened and the guest is in the car; ending that journey early is a conversation with the driver, not a
button on a web page.

Cancelling an `EN_ROUTE` trip has to reach the driver, or they keep driving to an airport for nobody.
`driver_manifest` therefore also returns a trip cancelled within the last two hours, and the console
shows it struck through with **"This trip was cancelled — if you're already on your way, turn back."**
It has no navigation link, no geofence reading and no buttons, and after two hours it drops off the
runsheet by itself.

The guest's cancel button also now reads the result. `rsvp_ride_cancel` returns false when the ride moved
on underneath the confirmation dialog — the driver started the trip while it was open — and that used to
be discarded, so the button appeared to do nothing at all.

### The two gates on a trip

1. **PIN handshake.** Every guest on a ride gets a 4-digit PIN, shown on their RSVP page. The driver
   cannot start until one of them reads it out. The driver's own manifest never shows it.
2. **Geofence.** A trip can only start inside the pickup circle and end inside the drop-off one
   (default 250 m; the airport is 600 m). Outside it, the driver can raise an override request, which
   appears in the dispatch queue for approval.

Both are enforced in `driver_start_trip` / `driver_end_trip` in Postgres. The driver console runs the
same distance check for instant feedback, but that copy is only cosmetic — a client-side geofence is
bypassed by anyone who opens devtools, so the database is what actually decides.

### What a guest can see

`rsvp_transport_lookup(token)` returns only their own rides, and `ride_driver_position(token, ride)`
answers **only while that ride is `EN_ROUTE` or `IN_PROGRESS`**. A guest can watch the car that is
coming for them and nothing else — not a driver's whereabouts between jobs, and not another guest's
ride. Verified both ways.

Nothing on the board above reaches the guest portal. The nearest a guest gets is the aggregate from
`transport_nearby_drivers` — how many cars, the nearest to the nearest half-kilometre, a rough ETA. When
that answer is **zero** the card says so and the Book button changes its label to **Join the queue**;
it was briefly disabled instead, back when `rsvp_ride_request` would have refused the submit anyway.
A null answer means "we couldn't ask", never "nothing free", so an older database or a failed call
never changes what the button does.

### Setting it up

1. Vendors tab → add the cab company as a **Transport** vendor with its cost.
2. Transport → **Places** → *Add airport & stations* seeds Kolkata's four hubs; add your bus stands,
   hotels and venues with coordinates. Either click the spot on the dialog's map (the latitude and
   longitude boxes fill in, and the ring shows the geofence) or type the numbers. Pasting
   "22.57, 88.36" or a Google Maps link into either box fills both. The boxes are the one copy of the
   coordinates: a click writes into them and typing moves the pin, so whichever was done last is what
   gets saved.
   Bus stands are not seeded on purpose — a geofence on a guessed spot breaks trip start and end.
   A place can be deleted from its row, and every ride that starts or ends there goes with it:
   completed, cancelled and live ones, along with their guests, route points and declines
   (`20261022` makes both of `rides`' location keys `on delete cascade`). The confirm counts the
   rides first and calls out any still booked or on the road. To keep the history, edit the place
   instead.
3. Transport → **Fleet** → add each car, link it to that vendor, set hire dates and seats.
4. Transport → **Drivers** → add each driver against a car with a PIN, then send them their link and
   their PIN as two separate messages.
5. Transport → **Shifts** → set the hours, and check the window at the top says the dates you expect.

A driver with no vehicle can never be dispatched — the vehicle carries the seat count and the hire
dates — and the Drivers table says so on the row. The Shifts tab is the place to check the whole thing
hangs together: if it says no guest can book a cab, one of the hire dates, driver assignments or rosters
doesn't line up, and it says which.

### Road snapping

Not wired up. Markers animate by interpolating between raw GPS fixes, which at a cab's update rate
looks smooth enough. OSRM's public demo server is explicitly not for production use and is rate-limited,
so it isn't used; `lib/geo.ts` marks the seam where OSRM or OpenRouteService drops in if the trail ever
looks jagged.

## Backups and CI

Two GitHub Actions in `.github/workflows/`:

- **`ci.yml`** runs `npm run typecheck`, `npm test` and `npm run build` on every pull request and every
  push to `main`. It needs no secrets — `lib/supabaseClient.ts` falls back to the publishable URL and key.
  (`npm run lint` is gone: Next 16 removed `next lint`, and the repo has no ESLint config.)
- **Unit tests** (`npm test`, Vitest) sit beside the pure modules they cover as `lib/*.test.ts`: the
  guest/bed/room/plate counting in `lib/guests.ts`, the CSV reader, the bulk-import planner, the vCard
  reader and contact matching, date arithmetic, and the roster and IST helpers in `lib/transport.ts`.
  They pin the rules this README describes — a family of five is five people and two rooms, a declined
  member doesn't leave their party short, 22:00 → 06:00 runs into the next morning — so a refactor of
  `app/page.tsx` can lean on them.
- **`db-backup.yml`** dumps the `public` schema every night at 03:00 IST, encrypts it, and keeps it as a
  workflow artifact for 30 days (Actions → *Nightly database backup* → a run → *Artifacts*). It is
  encrypted because anyone signed in to GitHub can download the artifacts of a public repository. The free plan has
  no point-in-time recovery and no downloadable backups, so this is the only copy of the guest list
  outside Supabase. It can also be run by hand from the Actions tab.

### Setting up the backup (once)

The job connects as `backup_reader`, a role that can read everything and change nothing — never as
`postgres`, so a leaked secret can't drop a table. In the Supabase SQL Editor, with a long random
password of your own:

```sql
create role backup_reader login bypassrls password '<a long random password>';
grant usage on schema public to backup_reader;
grant select on all tables in schema public to backup_reader;
grant select on all sequences in schema public to backup_reader;
alter default privileges for role postgres in schema public grant select on tables to backup_reader;
alter default privileges for role postgres in schema public grant select on sequences to backup_reader;
```

`bypassrls` is required, not a convenience: every table here has RLS on, and `pg_dump` refuses to dump
a table whose rows a policy would filter rather than hand back a partial copy.

Then take the **Session pooler** connection string from Dashboard → Connect (GitHub's runners have no
IPv6, which the direct connection needs), change the user to `backup_reader.chyuonjrkiozevgweizd` and
the password to yours, and add it as the repository secret `SUPABASE_BACKUP_DB_URL` (Settings →
Secrets and variables → Actions) — a **repository** secret, not one under an environment, which a job
only sees if it declares that environment.

Add a second repository secret, `BACKUP_PASSPHRASE`: a long random passphrase that the dump is
encrypted with (gpg, AES-256) before it is uploaded. Keep a copy somewhere other than GitHub, such as a
password manager. Without it a backup can't be opened, and GitHub won't show a secret again once saved.
The job refuses to run if this secret is missing, so it never uploads a readable dump. Run the workflow
once by hand to check it.

Any password works, raw or percent-encoded: the job splits the URL into libpq's `PG*` variables and
masks the password before it runs, so it is never parsed as part of a URL. (The first version passed the
URL to `pg_dump` whole, and a raw `%` in the password made libpq refuse it and quote the rest of the
password in the run log — GitHub only masks a secret it sees whole. That run was deleted and the
password rotated.) To rotate: `alter role backup_reader password '<new one>';`, then update the secret.

**Restoring** — download the artifact, decrypt it (gpg asks for the passphrase) and, against a scratch
project first, restore it:

```
gpg --decrypt --output wedding.dump wedding.dump.gpg
pg_restore --clean --if-exists --no-owner --no-privileges -d "<db url>" wedding.dump
```

It holds the `public` schema only. Accounts live in `auth.users` and are not in it; restored into the
same project they line up again, since `event_members` keys on the same user ids.

## Deploying

This repo is connected to GitHub (`SubhadipGitHub/Wedding-Command-Center`) and linked to the Vercel project **`wedding-command-center`** (team `subhadipgithubs-projects`). Pushing to `main` builds and deploys production automatically — no manual deploy step:

```
git push origin main
```

## License

MIT. See `LICENSE`. Fonts, the vendored agent skills and the npm dependencies keep their own licences, listed in `THIRD-PARTY-NOTICES.md`.

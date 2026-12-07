# Legal exposure audit

Date: 2026-09-19 · Scope: the whole repository at `claude/legal-compliance-audit-0y4m8p`

Seven items were raised. **Two had something in this codebase to attach to and
were changed. One was already done. Four describe features this app does not
have** — there is no billing, no marketing email, and no analytics of any kind.
This file records what was checked and how, so the negative findings are
evidence rather than an absence of work, and so nobody re-opens them next quarter.

Nothing here is legal advice, and none of it has been through a lawyer. The
same banner already sits at the top of `/privacy` and `/terms`.

The changes below typecheck (`npx tsc --noEmit`, clean), build (`npm run build`,
all 12 routes), and were then driven in a real browser against a local
production server — see *Verification* at the bottom for what that showed.

---

## The shape of the thing being audited

Several findings turn on this, so it is worth stating once. Wedding Command Deck
is a private tool one family runs for one wedding. There is no company, nothing
is charged, and there is no public sign-up. Three kinds of people appear in it:

| | How they get in | Account? |
|---|---|---|
| **Organisers** | Google sign-in, or a password account made in the Supabase dashboard | yes |
| **Guests** | a personal invitation link the family issues | no |
| **Drivers** | a console link plus a PIN | no |

Two of the three never create an account at all. That is why the age gate has
exactly one place to sit, and why most of the consumer-protection items below
have nowhere to sit.

---

## 1. Age gate on signup — CHANGED

**Found:** no signup form exists (`app/AuthScreen.tsx` has sign-in and password
reset only). The single account-creating path is "Continue with Google", which
makes the Supabase user on first use. Nothing asked for an age.

**Changed:** a declaration checkbox now gates that button.

- `lib/ageGate.ts` *(new)* — the declaration and its per-browser store.
- `app/AuthScreen.tsx` — checkbox, disabled button, hint text, and a refusal in
  the handler itself so the `disabled` attribute is not the only thing enforcing it.

Asked once per browser and remembered, so it is a first-visit checkbox rather
than a toll on every sign-in. Recorded *before* the OAuth redirect, because on
success the browser leaves the page and never returns to run a line placed after.
Password sign-in is deliberately not gated: it cannot create an account.

**Honest assessment:** COPPA reaches commercial operators of services directed
to children, or ones with actual knowledge they are collecting from under-13s.
This is neither — no sign-up funnel, no child-directed content, no commercial
service, and the only people who ever reach this screen are the couple and
whoever is helping them. The change is cheap and harmless, and it is what stops
the app acquiring "actual knowledge" silently, but do not record it as having
closed a COPPA exposure that was open. It was not.

## 2. Self-host fonts instead of loading from Google — ALREADY DONE

**Found:** already self-hosted. `app/layout.tsx` imports from
`next/font/google`, which reads as the problem but is the fix: Next fetches the
font files at **build** time, emits them into the app's own static output, and
writes a local `@font-face` block. There is no `fonts.googleapis.com` or
`fonts.gstatic.com` anywhere in the shipped app — grep confirms the only two
hits in the repo are this import and a line in a vendored skill doc. No
visitor's browser contacts Google, no visitor IP or Referer reaches Google, and
there is nothing to consent to. That is the substance of the German
Google-Fonts rulings, and it is already satisfied.

**Verified against the build output**, not just the source. After `npm run build`:

- Ten `.woff2` files are emitted under `.next/static/media/`, served from this
  app's own origin.
- The rendered `<head>` preloads them from `/_next/static/media/...`. There is
  no stylesheet link to Google.
- Every external host appearing anywhere in the rendered HTML:
  `chyuonjrkiozevgweizd.supabase.co`, `tile.openstreetmap.org`,
  `www.gravatar.com`. No Google font host, on any page.
- The two `fonts.googleapis.com` strings that do survive the build are in a
  server-side sourcemap and the Turbopack cache. Neither is served to a browser
  and neither is a request.

**Changed:** `app/layout.tsx` — a comment saying so, because this line will be
flagged on sight by the next reviewer, and the plausible "fix" (a `<link>` to
`fonts.googleapis.com`) would *introduce* the exposure it looks like it removes.

**Since then (December 2026):** the fonts moved to `next/font/local`, with the
files in `app/fonts/` (built by `scripts/build-fonts.py` from the same
open-licence sources, licences alongside). The reason was reliability, not
privacy: `next/font/google` made every build depend on reaching
`fonts.gstatic.com`, and builds on `main` failed when it didn't answer. For
visitors nothing changes. The files are still served from the app's own
origin. The build no longer contacts Google either.

**The real version of this issue, which is still open.** Two third parties do
receive visitor IP addresses at runtime:

- **Gravatar (Automattic)** — the deck fetches organiser avatars, sending
  Gravatar a hash of the account email plus the browser's IP. Until
  2026-09-26 it also fetched an identicon for every guest, party, vendor and
  hotel row, seeded with an MD5 of name + phone — which contradicted `/privacy`
  and is reversible for a ten-digit number. Those rows now draw initials only.
- **OpenStreetMap** — the live map's tiles, sending OSM the viewer's IP and
  roughly which area is on screen.

Both show up in the host list above — which is the point: that same command is
how you check this claim, and the two hosts it leaves behind are the two that
matter. Both are disclosed in `/privacy` and neither was changed here — removing them
alters how the app looks and works, which is past what an audit should do on
its own. If the font item was motivated by third-party IP leakage, **this is
where that concern actually lands**, and it is a product decision worth taking:
Gravatar can be dropped for organisers too (everyone else already gets
initials), and OSM tiles can be self-proxied.

## 3. Session replay off by default, inputs masked — NOT APPLICABLE

**Found:** there is no session replay, and no analytics of any kind. Searched
the full source for PostHog, Sentry, LogRocket, FullStory, Hotjar, Mixpanel,
Datadog, Microsoft Clarity, Amplitude, `gtag`, and the strings `analytics` and
`session replay`. **One hit in the entire repository**, in `app/privacy/page.tsx`:

> "There is no analytics, no advertising, no tracking pixel and no profiling."

`package.json` confirms it — the dependencies are Supabase, Leaflet,
lucide-react, Next, React and web-push. Nothing to turn off and no inputs to mask.

**Recommendation, not shipped:** the durable version of "no session replay" is a
Content-Security-Policy that makes adding one a visible act rather than a quiet
`npm install`. `next.config.js` already sets `X-Content-Type-Options`,
`X-Frame-Options` and `Referrer-Policy`, so it is the natural home. It was left
out because this app has an inline theme script that runs before first paint
(`lib/theme.ts`), so a correct CSP needs a nonce, and shipping an untested one
breaks the first render for everybody. Worth doing deliberately, with the app
running in front of you.

## 4. Unsubscribe link and physical address on marketing email — NOT APPLICABLE

**Found:** this app sends no email. There is no Resend, SendGrid, Mailgun,
Postmark, nodemailer or SMTP anywhere in it. The only server-side route is
`app/api/push/route.ts`, which sends **Web Push notifications** — operational
messages about a specific ride, to a browser that asked for them, revocable in
the browser's own permission settings. Not email, and not marketing.

Two emails do reach people, both from Supabase Auth and neither from this code:
the password-reset link, and Google's own OAuth mail. Both are transactional —
CAN-SPAM §7702(17) exempts transactional or relationship messages from the
unsubscribe and physical-address requirements — and neither is under this
repository's control.

There is also nothing to *become* marketing email by accident: `/terms` §3 and
§4 already forbid using the guest list as a mailing list.

## 5. Renewal terms and cancel instructions by the subscribe button — NOT APPLICABLE

**Found:** there is no subscribe button, no billing, no payment processor and no
paid plan. No Stripe, no checkout, no prices, no trials, no renewals. Every
`plan`/`subscription` hit in the source is either a CSV **import plan**
(`lib/bulkImport.ts`, `BulkUploadModal.tsx`) or a **Web Push subscription**
(`app/api/push/route.ts`) — different senses of the same words.

`/terms` §1 already states it: *"It is not a commercial service, there is no
company behind it, nothing is charged for it."*

ROSCA, the FTC's negative-option rule and the state auto-renewal statutes all
require a recurring charge to attach to. There is none. **Do not build a
checkout page to hang this disclosure on** — that would create the exposure
rather than close it. If billing is ever added, this is the item to reopen,
and the disclosure belongs adjacent to the charge button, before the charge.

## 6. DMCA designated agent — PARTIALLY DONE, rest is off-repo

**Found:** no copyright complaint route existed, and there is real user-uploaded
content, albeit a small amount: a ceremony's `hero_image_url`
(`supabase/migrations/20260908_event_media.sql`) and a driver's profile
photograph (`driver_set_photo`, `app/drive/[token]/DriverConsole.tsx`).
Since `20260927_invitation_experience.sql` the family can also publish a hero
photo (and one per guest category), gallery photos and a music track to every
guest — all pasted links, none hosted by the app, all covered by the same §5
route. The Invitation tab tells them the track must be one they may share.
Guests' quiz answers are guest data like any other reply: stored against the
guest row, deleted with it (`on delete cascade`), shown to other guests only as
per-option totals, and to the deck by name.

**Changed:** `app/terms/page.tsx` — a new §5, *Copyright complaints*: what to
include in a notice, where to send it, and what happens next. Sections 5–7
renumbered to 6–8. The address comes from a `COPYRIGHT_CONTACT` env var; with
none set the page says "the family running the event" rather than printing a
made-up address, which would be worse than none because it would look like
somewhere a notice had been sent.

**What was NOT done, and cannot be from here.** Registering a DMCA designated
agent is a filing with the U.S. Copyright Office, not a code change. It needs:

1. an account at https://dmca.copyright.gov;
2. the service provider's **legal name and physical address** — this app has no
   legal entity behind it, which is the actual blocker, not the paperwork;
3. an agent's name, address, phone and email;
4. a $6 fee; and
5. re-registration every three years, or the safe harbour lapses.

§5 says plainly that it is a takedown address and not a statutory shield, so
nobody reads it as protection that has not been applied for. §512(c) safe
harbour matters when strangers upload to a service at scale; here the uploaders
are a family and their drivers, and the realistic exposure is close to nil.
Register an agent **before** this is ever run as a public service.

## 7. Everything else noticed in passing

Not asked for, not changed, listed because an audit that saw them and said
nothing would be the worse document:

- **`/privacy` and `/terms` are both still marked "not yet reviewed by a
  lawyer."** That banner is the single largest item on this page. The content is
  accurate against the schema and the code; whether it is *sufficient* is the
  open question, and the one thing here that genuinely needs a professional.
- **Location history has no retention limit.** `/privacy` says so honestly:
  driver position trails are kept until the ride or the event is deleted.
  A timed purge is the cleanest fix; deleting the event after the wedding is the
  cheap one, and the privacy page already tells the family to do it.
- **`PUSH_CONTACT` defaults to `hello@example.com`** in `app/api/push/route.ts`.
  Harmless placeholder, but VAPID exists so a push service has somebody real to
  complain to. Set it in production.

---

## Files touched

| File | Change |
|---|---|
| `lib/ageGate.ts` | new — age declaration, stored per browser |
| `app/AuthScreen.tsx` | age gate on the account-creating path |
| `app/terms/page.tsx` | new §5 copyright complaints; §5–7 renumbered to §6–8; `UPDATED` moved |
| `app/layout.tsx` | comment recording that the fonts are already self-hosted |
| `COMPLIANCE.md` | new — this file |

---

## Verification

`npx tsc --noEmit` clean. `npm run build` succeeds across all 12 routes.

The age gate was then exercised in headless Chromium against `next start`, not
just read in the source:

| | checkbox shown | Google button | hint shown |
|---|---|---|---|
| first visit | yes | **disabled** | yes |
| after ticking | yes | enabled | no |
| return visit, declaration stored | **no** | enabled | — |

So the gate blocks the account-creating path on a first visit, releases it on
the declaration, and does not re-ask a browser that has already answered.

**The same run re-checked the font finding the hard way.** Every outbound
request the browser made while loading the sign-in screen was recorded. The
complete list of hosts contacted:

```
127.0.0.1:3210
```

One host — the app's own. No `fonts.googleapis.com`, no `fonts.gstatic.com`.
This is the claim in §2 confirmed at runtime rather than inferred from build
artifacts. (Gravatar and OSM are absent here only because they load inside the
signed-in deck and the map, not on the sign-in screen; §2 still stands.)

Not covered: the app was never pointed at a live Supabase project, so nothing
past the sign-in screen was exercised — which is fine, because nothing past it
was changed.

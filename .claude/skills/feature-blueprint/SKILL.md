---
name: feature-blueprint
description: The template and checklist for designing a feature in Wedding Command Deck before building it — surfaces, schema, RLS, public functions, file plan, build order across backend/frontend agents, verification and docs. Use when planning any non-trivial change, or when asked to "design", "plan", "architect" or "scope" something.
argument-hint: <feature in one line>
---

# Feature blueprint

Produce this document and keep it short. Each section gets a few lines, or "n/a" with a reason. Record decisions, not surveys. Name a rejected alternative in one line only if someone would otherwise propose it.

---

## 1. Problem

Who hits it: organiser (which role?), guest or driver. What they do today and why that's bad. What "done" looks like from their side. One paragraph.

## 2. Surfaces

Tick the ones that are affected and say what changes on each:

- [ ] **Deck**: which tab or panel? (If it's new, it gets its own file in `app/components/`.)
- [ ] **Guest link** `/rsvp/[token]`
- [ ] **Driver console** `/drive/[token]`
- [ ] **Push / notifications** (`useDeckAlerts`, `Notifications.tsx`, `rides_push_notify`, `/api/push`)
- [ ] **Offline / PWA** (`public/sw.js` caches nothing, on purpose)

## 3. Data

- New tables or columns, with types, defaults, `not null`, and FKs with `on delete` behaviour.
- `event_id` scoping (it is always present; say otherwise only with a reason).
- Indexes that serve the queries the UI will actually run.
- Does it change a **count** that already exists? If so, name the function in `lib/guests.ts` / `lib/insights.ts` that changes. Never add a second definition.
- Migrations needed: the next filename in sequence (see `supabase-migration`).

## 4. Access

- Which roles can read and which can write, expressed as `can_read_event` / `can_write_event` / `can_admin_event` / `is_event_owner`.
- The new token-gated functions the guest or driver needs. For each one: what it takes, the exact columns it returns, and what it clamps. Check it against `public-link-audit` section C.
- Anything that needs server code and why a Postgres function can't do it. It must hold no DB key if it can avoid one, like `/api/push`.

## 5. UX notes

- Phone first for the guest and driver surfaces. For the deck, how it folds below 860px.
- Loading, empty, error and offline states.
- The copy that matters (hand it to `marketing` if guest-facing).
- Accessibility risks specific to this feature.

## 6. Build order

A numbered list that alternates between owners, each step small enough to verify:

1. **backend-developer**: migration `YYYYMMDD_…sql` (tables, policies, functions), not applied yet
2. **backend-developer**: `lib/…` pure logic plus types in `lib/types.ts`
3. **frontend-developer**: component(s)
4. **marketing**: copy pass on guest-facing strings
5. **user**: approve and apply the migration to the live project
6. **all**: `ship-check`

## 7. Verification

The concrete checks that prove it works: the SQL run as `anon`/`authenticated`, the screens and states to look at, and the edge cases (a viewer role, an unknown token, no network, IST midnight rollovers, a party split across rooms).

## 8. Risks and reversibility

Anything hard to undo: a live-data backfill, dropping a column, a new `anon` grant, or a new third party or data collection (which triggers a `COMPLIANCE.md` and `/privacy` update). Each one needs the user's explicit OK.

## 9. Docs

The README sections to add or update, and the Migrations table rows.

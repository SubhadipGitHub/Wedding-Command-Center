# Wedding Command Deck

Multi-user Rooms / Guests / Vendors / Overview / Calendar tracker for the Dutta wedding (Dec 10–13, 2026). Next.js 16 (App Router) + Supabase (Postgres + Auth), deployed to Vercel.

This is a local copy of the source for backup / editing outside the Cowork session. It was built and deployed from a Cowork cloud session directly to Vercel (no GitHub repo involved), so this folder has no git history yet — see "Putting this under git" below if you want one.

## Live app

https://wedding-command-deck.vercel.app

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

- `app/page.tsx` — the entire application (all five tabs: Overview, Calendar, Rooms, Guests, Vendors)
- `app/layout.tsx` — root layout, font loading
- `app/globals.css` — design tokens, animations, layout shell
- `lib/supabaseClient.ts` — Supabase client setup

## Data model (Supabase)

- `hotels`, `room_bookings` (one row per accommodation booking, date-range based), `room_assignments` (guest ↔ booking, whole-stay or per-night), `guests`, `vendors`, `timeline_events`
- `room_blocks_archived_20260901` is a leftover archive table from an earlier per-date booking model — safe to drop once the range-booking model has been in use a while

## Deploying

Deployed directly from a Cowork session via the Vercel MCP tool (file-tree deploy, no git push required). If you'd rather deploy from git going forward, connect this folder as a GitHub repo and link it to the existing Vercel project (`wedding-command-deck`) — Vercel will then build from pushes instead.

## Putting this under git

```
git init
git add .
git commit -m "Initial commit: wedding-command-deck"
```

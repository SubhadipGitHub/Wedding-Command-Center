---
name: ship-check
description: The pre-PR gate for Wedding Command Deck — branch freshness, typecheck, production build, token/dark-mode sweep, public-link check, a real look in the browser, and README/migration ledger updates. Use before committing, opening a PR, or saying a change is done.
---

# Ship check

Run the steps in order and report each one as **pass**, **fail (with output)** or **skipped (with the reason)**. Never report a step as passing if it did not run.

## 1. Branch is current

```bash
git fetch -q
git rev-list --count HEAD..origin/main   # must be 0; if not, rebase or merge main first
git status -sb
```

The live database tracks `main`. A branch that is behind may be built on a schema that no longer exists.

## 2. Types

```bash
npx tsc --noEmit
```

## 3. Production build

```bash
npm run build
```

It must finish with every route listed. Read any new warnings; they are often real hydration or dynamic-rendering problems. (`next lint` is not part of the gate. Next 16 removed it.)

## 4. Diff sweeps

```bash
# raw colours outside the token file
git diff origin/main -- app lib | grep -nE '^\+.*(#[0-9a-fA-F]{3,8}\b|rgba?\()' | grep -v globals.css

# a public page reading a table directly
grep -rnE "\.from\(\s*[\"'`]" app/rsvp app/drive

# secrets or service-role keys in client code
git diff origin/main | grep -niE 'service_role|VAPID_PRIVATE|PUSH_SHARED_SECRET' | grep -v 'process\.env'

# stray debugging
git diff origin/main -- app lib | grep -nE '^\+.*(console\.log|debugger)'
```

Every hit either gets fixed or gets a one-line justification in the report.

If the diff touches `app/rsvp`, `app/drive`, `app/api` or `supabase/`, also run the **`public-link-audit`** skill.

## 5. Look at it

Run `npm run dev` (the `wedding-dev` config in `.claude/launch.json`, port 3000) and open the changed screens:

- light **and** dark theme
- desktop width **and** 375px
- the loading, empty and error states of anything that fetches
- for guest or driver pages, a real token URL if one is available

Name the screens you checked. If you couldn't drive a browser, say so. Don't imply you did.

## 6. Paperwork

- **README**: update the section for the area you changed. It is the project's design record, and later decisions lean on it.
- **Migrations**: new files are listed in the README's Migrations table. Applied ones have their IST date, and unapplied ones say so.
- **COMPLIANCE.md / `/privacy`**: update them if the change adds data collection, a third party, or a new kind of message.
- **Commit message**: an imperative subject that says what changed for the user, then a prose body explaining *why*, like the existing history. End with the attribution trailer the session specifies.

## 7. Report

Give a short table of steps and results, then anything the reviewer should look at by hand.

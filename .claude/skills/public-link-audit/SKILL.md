---
name: public-link-audit
description: Security audit for the no-account surfaces of Wedding Command Deck — the guest RSVP link (/rsvp/[token]) and the driver console (/drive/[token]) — and every anon-callable function behind them. Use before merging any change to those routes, to an rsvp_*/driver_* function, to a grant, or when asked "can a guest see X?".
argument-hint: [function name or route]
---

# Public link audit

Two surfaces are reachable without an account: guests (link only) and drivers (link plus PIN). They hold the publishable anon key, which is public by design. Their safety rests entirely on two things. The anon role can read **no tables**, and every function it can execute returns only what that one token's holder should see.

Work through each check and report **pass / fail / not checked** with the evidence: the file and line, or the query and its output.

## A. Nothing reads a table from a public page

```bash
grep -rnE "\.from\(\s*[\"'`]" app/rsvp app/drive   # a table name; skips Array.from
```
Expect **no matches**. Public pages use `.rpc(...)` only. Any `.from(` there is a fail, even if RLS would refuse it today.

## B. The anon role's reach, from the live database

Run these read-only with Supabase MCP `execute_sql`:

```sql
-- tables anon can touch at all (expect: none)
select table_name, privilege_type from information_schema.role_table_grants
where grantee = 'anon' and table_schema = 'public';

-- functions anon can execute (expect: only rsvp_* / driver-console functions you can name)
select p.proname, pg_get_function_identity_arguments(p.oid) args
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')
order by 1;

-- every policy must be `to authenticated`; flag any that include anon or public
select tablename, policyname, roles from pg_policies
where schemaname = 'public' and not (roles = '{authenticated}');
```

Compare the function list against the previous audit or `git log -p supabase/migrations`. Every new name needs a reason.

## C. Each anon-callable function

For each one, read its definition (`select pg_get_functiondef('public.<fn>'::regproc)`) and check:

1. It is `security definer` **and** has `set search_path = public, pg_temp`.
2. It resolves **exactly one** guest, driver or ride from the token. Everything else is joined from that row. It never uses an `event_id`, `guest_id` or `ride_id` taken from an argument without re-deriving it from the token.
3. It returns a **fixed column list** with no `select *`, and none of: other guests' names or contacts, phone numbers beyond the caller's own, costs, vendor data, internal notes, or other parties' room occupants.
4. On writes, inputs are clamped or intersected (headcount ≤ `invited_count`, events ⊆ invited events), free text is length-capped, and enums are checked. A guest can narrow what they were given, never widen it.
5. "Answer-revealing" data, such as quiz answers and counts, is withheld until the caller has acted.
6. An unknown or malformed token returns nothing and raises nothing that leaks which part was wrong.
7. Driver functions take the session from `driver_login` (the PIN is checked there, against a bcrypt hash) and resolve it through `driver_from_session`, which checks expiry and `drivers.is_active`. No driver function trusts a `driver_id` argument.

## D. The page itself

- `generateMetadata` (link previews) uses the same token-gated RPC with a timeout, and `robots: { index: false, follow: false }`.
- No token, PIN or phone number ends up in `console.log`, in an error message shown to someone else, or in a URL other than the one the family issued.
- The route's manifest keeps the token in `start_url` only for that holder's own install.
- `next.config.js` still sends `X-Frame-Options: DENY`, `nosniff` and `strict-origin-when-cross-origin`.

## E. Push

- `app/api/push/route.ts` holds no Supabase key and compares the shared secret in constant time.
- Nothing in the payload that Postgres builds for a guest or driver names another guest.

## Report

List findings from most to least severe, each with its location and a concrete way it would be exploited. If the audit found nothing, say which checks ran and which were skipped (for example, "B not run: no database access in this session").

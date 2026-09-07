import { useEffect, useState } from "react";

// Remembering which tab you were on.
//
// Every surface here — the family's deck, the guest's invitation, the driver's
// console — is a set of tabs over live data, and a reload used to drop you back
// on the first one. That is worst exactly where it matters most: a driver whose
// phone reloads mid-shift, or a guest who pulls-to-refresh while watching their
// cab, both landed somewhere other than where they were looking.
//
// The choice lives in localStorage, per browser, like the theme does — there is
// no account behind a guest link or a driver link to hang it on, and "which tab
// am I on" is a property of the screen in your hand rather than of who you are.
//
// Storage is read in an effect rather than in the initial state, deliberately.
// These are client components but Next still renders them on the server first,
// and reading localStorage during that first render is a hydration mismatch —
// the server has no idea what this browser remembers. So the first paint is the
// fallback and the remembered value lands a frame later, before anything the
// reader can act on has finished loading anyway.

/**
 * `useState` that survives a reload.
 *
 * @param key      Where to keep it. `null` disables persistence entirely, which
 *                 is what a caller passes while the id it scopes on (an account,
 *                 an event, a token) is still unknown.
 * @param fallback The value to use when nothing is stored — or when what is
 *                 stored is no longer one of the choices, which is what happens
 *                 to everyone already using the app when a tab is renamed.
 * @param isValid  Guard against that stale value. It is the caller's list of
 *                 legal values, not a type assertion for its own sake.
 */
export function useStickyState<T>(
  key: string | null,
  fallback: T,
  isValid: (v: unknown) => v is T
): [T, React.Dispatch<React.SetStateAction<T>>] {
  const [value, setValue] = useState<T>(fallback);
  // Which key the restore below has already run for. Held as state rather than
  // a ref so that the write effect can *skip its first pass*: it reads this in
  // the same effect flush that the restore writes it in, sees the old value,
  // and does nothing — which is what stops the fallback being written over the
  // stored choice before the restore has had a render to take effect.
  const [restoredFor, setRestoredFor] = useState<string | null>(null);

  useEffect(() => {
    if (!key) return;
    let next = fallback;
    try {
      const raw = window.localStorage.getItem(key);
      if (raw !== null) {
        const parsed = JSON.parse(raw);
        if (isValid(parsed)) next = parsed;
      }
    } catch {
      /* private browsing, or a half-written value — the fallback is fine */
    }
    setValue(next);
    setRestoredFor(key);
    // `fallback` and `isValid` are constants at every call site; re-running on
    // them would re-read storage on every render and undo the reader's choice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    if (!key || restoredFor !== key) return;
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* storage full or blocked — the app works, it just won't remember */
    }
  }, [key, restoredFor, value]);

  return [value, setValue];
}

/** Builds the `isValid` guard for a fixed set of tab names. */
export function oneOf<T extends string>(...allowed: T[]) {
  const set = new Set<string>(allowed);
  return (v: unknown): v is T => typeof v === "string" && set.has(v);
}

import { useCallback, useEffect, useState } from "react";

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

/** Sets `?param=value` without reloading. No-ops when it is already that. */
function writeParam(param: string, value: string, how: "push" | "replace") {
  const url = new URL(window.location.href);
  if (url.searchParams.get(param) === value) return;
  url.searchParams.set(param, value);
  const next = `${url.pathname}${url.search}${url.hash}`;
  // Picked from inside an open dialog (the phone's More sheet, Jump to…): take
  // the dialog's history entry rather than stacking another on it, so one Back
  // returns to the tab before.
  if (how === "push" && (window.history.state as { wcdModal?: string } | null)?.wcdModal) how = "replace";
  if (how === "push") window.history.pushState(null, "", next);
  else window.history.replaceState(null, "", next);
}

/**
 * `useStickyState` for a value that also belongs in the address bar.
 *
 * Which tab you are on is navigation, and navigation belongs in the URL. Kept
 * only in storage, as this was, the deck had one address for ten different
 * screens: you could not send someone "look at the transport tab", a bookmark
 * always reopened wherever you happened to stop last, and the browser's Back
 * button — pressed on the guests tab, meaning "back to rooms" — left the deck
 * entirely. None of those are fixable from localStorage, because none of them
 * are about this browser remembering; they are about the address naming what
 * you are looking at.
 *
 * The URL wins whenever it carries a legal value: a link has to show the sender
 * what they saw. Failing that the remembered choice is restored and written
 * back with `replaceState`, so a reload lands where you were without inventing
 * a history entry for a navigation nobody performed.
 *
 * Storage is kept alongside rather than replaced. It is what makes a fresh
 * visit to a bare `/` open where you left off, which the URL alone cannot do.
 */
export function useUrlState<T extends string>(
  param: string,
  key: string | null,
  fallback: T,
  isValid: (v: unknown) => v is T
): [T, (next: T, how?: "push" | "replace") => void] {
  const [value, setValue] = useState<T>(fallback);
  // Same role as in useStickyState: lets the write effect skip its first pass so
  // the fallback is never saved over the stored choice.
  const [restoredFor, setRestoredFor] = useState<string | null>(null);

  useEffect(() => {
    // `key` is null until the account id is known, and the deck is not on screen
    // before that. Waiting also keeps the first pass from stamping the fallback
    // into the URL, which would then out-rank the stored choice on the second.
    if (!key) return;
    const fromUrl = new URLSearchParams(window.location.search).get(param);
    if (isValid(fromUrl)) {
      setValue(fromUrl);
      setRestoredFor(key);
      return;
    }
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
    writeParam(param, next, "replace");
    // `fallback` and `isValid` are constants at every call site — see the note
    // on the same effect in useStickyState.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, param]);

  // Back and forward step between tabs rather than out of the deck.
  useEffect(() => {
    function onPop() {
      const fromUrl = new URLSearchParams(window.location.search).get(param);
      if (isValid(fromUrl)) setValue(fromUrl);
    }
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [param]);

  useEffect(() => {
    if (!key || restoredFor !== key) return;
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* storage full or blocked — the app works, it just won't remember */
    }
  }, [key, restoredFor, value]);

  // A real history entry, so Back undoes the tab change. `writeParam` no-ops
  // when the tab is already the one asked for, which is what stops a second
  // click on the active tab stacking a duplicate entry. "replace" is for a
  // correction nobody asked for (a tab this role may not open): pushing that
  // one left Back bouncing between the refused tab and the redirect forever.
  const set = useCallback(
    (next: T, how: "push" | "replace" = "push") => {
      setValue(next);
      writeParam(param, next, how);
    },
    [param]
  );

  return [value, set];
}

/** Builds the `isValid` guard for a fixed set of tab names. */
export function oneOf<T extends string>(...allowed: T[]) {
  const set = new Set<string>(allowed);
  return (v: unknown): v is T => typeof v === "string" && set.has(v);
}

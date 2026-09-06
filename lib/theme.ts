// Light, dark, or whatever the device says.
//
// Three states, not two: "system" is the default and means the page follows
// `prefers-color-scheme`, which is what most people actually want. Choosing
// light or dark explicitly stamps `data-theme` on <html>, and the CSS is
// written so that stamp beats the media query in both directions.
//
// The choice is per browser (localStorage), not per account — it is a property
// of the screen you're looking at, not of who you are, and a guest opening an
// RSVP link has no account at all.

export type ThemeChoice = "light" | "dark" | "system";

export const THEME_KEY = "wcd.theme";

export function isThemeChoice(v: unknown): v is ThemeChoice {
  return v === "light" || v === "dark" || v === "system";
}

/** What's stored, or "system" if nothing is (or storage is unavailable). */
export function readThemeChoice(): ThemeChoice {
  try {
    const raw = window.localStorage.getItem(THEME_KEY);
    return isThemeChoice(raw) ? raw : "system";
  } catch {
    return "system";
  }
}

/** Stamp the choice on <html> and remember it. */
export function applyThemeChoice(choice: ThemeChoice) {
  const root = document.documentElement;
  if (choice === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", choice);
  try {
    if (choice === "system") window.localStorage.removeItem(THEME_KEY);
    else window.localStorage.setItem(THEME_KEY, choice);
  } catch {
    /* private browsing — the page still looks right, it just won't remember */
  }
}

/**
 * Runs in <head> before anything paints, so a dark-mode viewer never sees a
 * white flash. Inlined as a string because it has to execute before React
 * exists. Kept tiny and total — any throw here would block the page, so the
 * whole thing sits in a try/catch and failing simply falls back to "system".
 */
export const THEME_INIT_SCRIPT = `(function(){try{var c=localStorage.getItem(${JSON.stringify(
  THEME_KEY
)});if(c==="light"||c==="dark"){document.documentElement.setAttribute("data-theme",c)}}catch(e){}})();`;

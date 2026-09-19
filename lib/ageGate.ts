// The age declaration shown before an account is made.
// ---------------------------------------------------------------------------
// Only one path in this app creates an account: "Continue with Google", which
// makes the Supabase user on first use. Email+password has no sign-up form —
// those accounts are made in the Supabase dashboard by the family — so this is
// the single point where someone the app has never seen becomes a stored user,
// and therefore the only place a screen can sit.
//
// What it is for: COPPA turns on "actual knowledge" that an under-13 is
// handing over personal information. Asking, and recording the answer before
// the account exists, is what keeps the app from acquiring that knowledge
// silently. It is a declaration, not verification — nobody is checking an ID —
// which is the ordinary standard for a general-audience service.
//
// Why this is belt-and-braces here: this is a private wedding deck. Organisers
// are the couple and whoever is helping them; there is no sign-up funnel, no
// child-directed content and no commercial service for COPPA to attach to.
// Guests and drivers never make an account at all — they arrive on a link the
// family issued them — so they never see this and nothing about them is
// collected by them acting alone.
//
// Stored per browser rather than per account, because at the moment it is
// answered there is no account yet to hang it on. A new device asks again,
// which is one checkbox and the honest behaviour: the declaration is about the
// person at the keyboard, and the app cannot know that is the same person.

const KEY = "wcd.age-ack.v1";

/** The floor being declared. Under this, COPPA's parental-consent regime applies. */
export const MIN_AGE = 13;

/**
 * Has this browser already declared? Safe to call during render — it returns
 * false on the server and in a browser that blocks storage, so the caller's
 * first paint is always the un-declared one and the effect corrects it. Doing
 * it the other way round would be a hydration mismatch (see lib/sticky.ts).
 */
export function readAgeAck(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(KEY) === "1";
  } catch {
    // Private browsing, or storage switched off. The gate simply asks again,
    // which is the right failure: it never lets someone through undeclared.
    return false;
  }
}

/** Record the declaration. Failing to store it only costs one extra tick. */
export function writeAgeAck(): void {
  try {
    window.localStorage.setItem(KEY, "1");
  } catch {
    /* storage blocked — they declare again next time, which is fine */
  }
}

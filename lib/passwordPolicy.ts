// One definition of "strong enough", shared by every place a password is set.
//
// This mirrors what Supabase Auth enforces server-side (Dashboard →
// Authentication → Providers → Email: minimum length, plus the required
// character classes). The server is the one that actually decides — these
// checks exist so someone finds out while they're typing rather than after a
// round trip, and so the message says which rule they missed instead of a bare
// "password is too weak".
//
// If the dashboard settings change, change MIN_LENGTH and PASSWORD_RULES to
// match. Being stricter here than the server is safe; being looser just means
// the server rejects something this let through, which is handled.

/** Supabase's own default floor; anything under 8 isn't worth having. */
export const MIN_PASSWORD_LENGTH = 8;

/** The symbols Supabase counts as symbols. Straight from their docs. */
export const PASSWORD_SYMBOLS = "!@#$%^&*()_+-=[]{};'\\:\"|<>?,./`~";

const SYMBOL_SET = new Set(PASSWORD_SYMBOLS.split(""));

export type PasswordRule = {
  id: string;
  label: string;
  met: (password: string) => boolean;
};

export const PASSWORD_RULES: PasswordRule[] = [
  {
    id: "length",
    label: `At least ${MIN_PASSWORD_LENGTH} characters`,
    met: (p) => p.length >= MIN_PASSWORD_LENGTH,
  },
  { id: "lower", label: "A lowercase letter", met: (p) => /[a-z]/.test(p) },
  { id: "upper", label: "An uppercase letter", met: (p) => /[A-Z]/.test(p) },
  { id: "digit", label: "A number", met: (p) => /[0-9]/.test(p) },
  {
    id: "symbol",
    label: "A symbol (! ? @ # …)",
    met: (p) => p.split("").some((c) => SYMBOL_SET.has(c)),
  },
];

export type PasswordCheck = {
  results: { id: string; label: string; met: boolean }[];
  ok: boolean;
  /** What's still missing, as a sentence fragment: "a number and a symbol". */
  missing: string;
};

export function checkPassword(password: string): PasswordCheck {
  const results = PASSWORD_RULES.map((r) => ({ id: r.id, label: r.label, met: r.met(password) }));
  const unmet = results.filter((r) => !r.met).map((r) => r.label.toLowerCase());
  return {
    results,
    ok: unmet.length === 0,
    missing: joinWords(unmet),
  };
}

function joinWords(words: string[]): string {
  if (words.length === 0) return "";
  if (words.length === 1) return words[0];
  return `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

// ---------------------------------------------------------------------------
// Supabase's side of the same conversation
// ---------------------------------------------------------------------------
// When the server rejects a password it raises an AuthWeakPasswordError
// carrying `reasons`, and when someone signs in with a password that no longer
// meets the current rules it succeeds but returns `data.weakPassword` with the
// same shape. Both are recognised by duck-typing rather than by importing from
// @supabase/auth-js, which is a transitive dependency this app doesn't declare.

export type WeakPasswordReason = "length" | "characters" | "pwned" | string;

/** The reasons off an AuthWeakPasswordError, or null if it isn't one. */
export function weakPasswordReasons(error: unknown): WeakPasswordReason[] | null {
  const e = error as any;
  if (!e) return null;
  const named = e.name === "AuthWeakPasswordError";
  const reasons = Array.isArray(e.reasons) ? (e.reasons as WeakPasswordReason[]) : null;
  if (!named && !reasons) return null;
  return reasons && reasons.length > 0 ? reasons : ["characters"];
}

const REASON_TEXT: Record<string, string> = {
  length: `it's shorter than the ${MIN_PASSWORD_LENGTH} characters this project requires`,
  characters: "it's missing one of the character types this project requires (lowercase, uppercase, a number and a symbol)",
  pwned: "it appears in a public list of leaked passwords, so it's already known to attackers",
};

/** A sentence explaining why the server said no. */
export function describeWeakPassword(reasons: WeakPasswordReason[]): string {
  const parts = reasons.map((r) => REASON_TEXT[r] || `it was rejected as weak (${r})`);
  return `That password can't be used — ${joinWords(parts)}.`;
}

/** The same, phrased for someone who is already signed in with it. */
export function describeWeakPasswordInUse(reasons: WeakPasswordReason[]): string {
  const parts = reasons.map((r) => REASON_TEXT[r] || `it counts as weak (${r})`);
  return `Your password no longer meets this project's requirements — ${joinWords(parts)}.`;
}

/**
 * Where a sign-in stashes "the password you just used is weak" so the app can
 * raise it after the sign-in screen has gone. sessionStorage, not local: it is
 * about this sign-in, and it should not outlive the tab.
 */
export const WEAK_PASSWORD_KEY = "wcd.weakPassword";

export function rememberWeakPassword(reasons: WeakPasswordReason[]) {
  try {
    window.sessionStorage.setItem(WEAK_PASSWORD_KEY, JSON.stringify(reasons));
  } catch {
    /* private browsing — the nudge is a nicety, not a requirement */
  }
}

export function takeWeakPassword(): WeakPasswordReason[] | null {
  try {
    const raw = window.sessionStorage.getItem(WEAK_PASSWORD_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export function clearWeakPassword() {
  try {
    window.sessionStorage.removeItem(WEAK_PASSWORD_KEY);
  } catch {
    /* nothing to clear */
  }
}

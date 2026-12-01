// What the guest page reads about the invitation itself — the wording, the
// hero, the music, the gallery and the quiz — through the four token-gated
// functions added in migration 20260927. Every one of them may be missing on a
// database that hasn't had that migration yet, so everything that uses these
// rows treats null or empty as "leave this section out".

export type InvitationRow = {
  event_name: string | null;
  couple_names: string | null;
  date_line: string | null;
  tagline: string | null;
  hero_image_url: string | null;
  music_url: string | null;
  music_title: string | null;
  gate_enabled: boolean | null;
  wedding_date: string | null;
  location: string | null;
  // The call-outs under the hero (migration 20261004). Absent on an older
  // database, which reads as: no one to call, replies open, no deadline.
  contact_name?: string | null;
  contact_phone?: string | null;
  contact_whatsapp?: boolean | null;
  transport_phone?: string | null;
  transport_note?: string | null;
  rsvp_open?: boolean | null;
  reply_by?: string | null;
  // Migration 20261005: everyone a guest can ring, in order. See contactsFrom.
  contacts?: unknown;
  // Migration 20261006: the headcount ceiling and the room-date window.
  max_party?: number | null;
  stay_from?: string | null;
  stay_to?: string | null;
  // Migration 20261024: the locked invitation's line for a guest who
  // declined. Only ever filled in for that guest; false/null for everyone else.
  declined_note_on?: boolean | null;
  declined_note?: string | null;
};

export type GalleryRow = {
  image_url: string;
  caption: string | null;
};

// `correct_index` and `counts` only arrive once this guest has answered —
// the server holds them back until then.
export type QuizRow = {
  question_id: string;
  kind: "trivia" | "poll";
  prompt: string;
  options: string[];
  my_choice: number | null;
  correct_index: number | null;
  counts: number[] | null;
};

/** "Subhadip & Sneha" → ["Subhadip", "Sneha"]; null for anything that isn't two names. */
export function splitCouple(names: string): [string, string] | null {
  const parts = names.split(/\s*&\s*|\s+and\s+/i).map((p) => p.trim()).filter(Boolean);
  return parts.length === 2 ? [parts[0], parts[1]] : null;
}

/** "Subhadip & Sneha" → "S&S"; anything without an ampersand → its first letter. */
export function monogramFor(names: string | null | undefined): string {
  const parts = (names || "")
    .split(/\s*(?:&|\band\b|\+)\s*/i)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}&${parts[1][0]}`.toUpperCase();
  return (parts[0]?.[0] || "♥").toUpperCase();
}

/** Whether the viewer asked the OS for less motion. Safe to call during render on the client. */
export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

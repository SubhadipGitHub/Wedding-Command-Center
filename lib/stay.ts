// What's wrong with a guest's room dates, if anything — one rule for the RSVP
// page's messages and its tests, mirroring what rsvp_submit refuses.
//
// The date inputs' min/max only shape the picker; a typed date, or an arrival
// changed after the departure was set, slips past them. These are quiet
// mistakes that submit cleanly and surface days later as a room nobody can
// size, so the page says them under the fields and won't move on until
// they're fixed.

/** "2026-12-08" → "8 December". Midday, so no time zone moves the day. */
export function dayMonth(iso: string): string {
  const d = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "long" });
}

/** "We can host you from 8 to 16 December." — or null when the window is open. */
export function stayWindowLine(from: string | null, to: string | null): string | null {
  if (from && to) {
    const sameMonth = from.slice(0, 7) === to.slice(0, 7);
    const start = sameMonth ? String(Number(from.slice(8, 10))) : dayMonth(from);
    return `We can host you from ${start} to ${dayMonth(to)}.`;
  }
  if (from) return `We can host you from ${dayMonth(from)}.`;
  if (to) return `We can host you until ${dayMonth(to)}.`;
  return null;
}

export function stayDateErrors({
  wantsRoom,
  arrival,
  departure,
  from,
  to,
}: {
  /** Coming, travelling in, and asked for a room. Nothing applies otherwise. */
  wantsRoom: boolean;
  arrival: string;
  departure: string;
  /** The wedding's window; null on either side means no limit there. */
  from: string | null;
  to: string | null;
}): { arrival: string | null; departure: string | null } {
  if (!wantsRoom) return { arrival: null, departure: null };
  const outside = (d: string) => (from !== null && d < from) || (to !== null && d > to);
  const windowLine = stayWindowLine(from, to);

  const arrivalError = !arrival
    ? "Tell us when you arrive so we can hold the room from the right night."
    : outside(arrival)
      ? windowLine
      : null;

  const departureError = !departure
    ? "Tell us when you leave, so the room isn't held past the night you need it."
    : arrival && departure < arrival
      ? "That's before the day you arrive."
      : outside(departure)
        ? windowLine
        : null;

  return { arrival: arrivalError, departure: departureError };
}

// ISO date arithmetic, on YYYY-MM-DD strings.
//
// Everything the deck plans against is a calendar date, not a moment: a
// booking covers a night, a ceremony happens on a day. Keeping these as
// strings in UTC avoids the whole class of bug where a stay shifts by one
// night because the laptop is in a different timezone than the wedding.
//
// These lived in app/page.tsx until the insight rules needed the same
// arithmetic; moved here rather than duplicated.

export function addDaysISO(iso: string, n: number): string {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/**
 * Every date from start to end, inclusive.
 *
 * Capped at 60 days, which is deliberate and load-bearing: this feeds the
 * Calendar tab's night-by-night grid and the wedding-window axis, and a
 * booking typed in with a wrong year would otherwise draw thousands of
 * columns. A wedding window wider than two months is a data-entry mistake,
 * not a use case. Empty when end precedes start.
 */
export function dateRangeISO(startISO: string, endISO: string): string[] {
  const out: string[] = [];
  let cur = startISO;
  let guard = 0;
  while (cur <= endISO && guard < 60) {
    out.push(cur);
    cur = addDaysISO(cur, 1);
    guard++;
  }
  return out;
}

export function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Whole days from `from` to `to`. Negative when `to` is in the past. */
export function daysBetweenISO(from: string, to: string): number {
  const a = new Date(from + "T00:00:00Z").getTime();
  const b = new Date(to + "T00:00:00Z").getTime();
  return Math.round((b - a) / 86400000);
}

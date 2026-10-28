// Formatting and filtering helpers shared across the deck.
//
// These lived inside app/page.tsx until the transport module needed the same
// currency, payment-status and search behaviour on the Transport tab. They
// moved here rather than being duplicated - behaviour is unchanged.

export function paymentBg(status: string) {
  return status === "paid" ? "var(--color-success-bg)" : status === "partial" ? "var(--color-warning-bg)" : "var(--color-danger-bg)";
}

export function paymentFg(status: string) {
  return status === "paid" ? "var(--color-success-fg)" : status === "partial" ? "var(--color-warning-fg)" : "var(--color-danger-fg)";
}

export function formatINR(n: number) {
  return "₹" + Math.round(n).toLocaleString("en-IN");
}

/**
 * "10 December 2026" — a date a guest reads back, in the wedding's own timezone.
 *
 * A bare `toLocaleDateString()` renders whatever the reader's browser is set to,
 * which for a numeric format is genuinely ambiguous: the same reply shows as
 * 12/10/2026 to a guest in the US and 10/12/2026 to one in the UK, and the
 * timestamp is an instant, so a late-evening IST reply can land on the previous
 * day for a reader further west. Spelling the month out removes the first
 * problem and pinning the zone removes the second.
 */
export function formatLongDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

/** "10 Dec 2026" — same guarantees as formatLongDate, for a dense table cell. */
export function formatShortDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

// Derives a pending/partial/paid status from the two amounts a booking or vendor
// actually carries, so the pill can't drift out of sync with the numbers.
export function derivePaymentStatus(totalCost: number | null, amountPaid: number): "pending" | "partial" | "paid" {
  const total = totalCost || 0;
  const paid = amountPaid || 0;
  if (total <= 0) return paid > 0 ? "partial" : "pending";
  if (paid <= 0) return "pending";
  if (paid >= total) return "paid";
  return "partial";
}

// Normalizes a free-text guest/vendor "contact" field into a wa.me-ready digit
// string. Assumes India (+91) for a bare 10-digit local mobile number, since
// that's the guest list's default shape; returns null when it doesn't look
// like a usable phone number at all (an email address, "ask sister", etc.).
export function toWhatsAppDigits(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 10) return "91" + digits;
  if (digits.length === 11 && digits.startsWith("0")) return "91" + digits.slice(1);
  if (digits.length === 12 && digits.startsWith("91")) return digits;
  if (digits.length === 13 && digits.startsWith("091")) return "91" + digits.slice(3);
  if (digits.length >= 11 && digits.length <= 15) return digits;
  return null;
}

// A blank `digits` is legitimate: wa.me with no number opens WhatsApp on its
// contact picker with the message pre-filled, which is the right fallback for
// someone whose phone number we never recorded. Silently hiding the option was
// worse — it looked like the feature was broken.
export function whatsappUrl(digits: string | null | undefined, message: string) {
  return `https://wa.me/${digits || ""}?text=${encodeURIComponent(message)}`;
}

/**
 * The origin the guest and driver links should point at.
 *
 * `window.location.origin` alone means a link copied while the deck is open on
 * localhost or on a Vercel preview URL is handed to a driver who cannot reach
 * it. Set NEXT_PUBLIC_SITE_URL to the real domain and every shared link uses
 * it wherever the deck itself is running.
 */
export function siteOrigin(): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL;
  if (configured) return configured.replace(/\/+$/, "");
  return typeof window !== "undefined" ? window.location.origin : "";
}

// What the RSVP page offers a guest as a meal preference, and what the Guests
// tab counts plates against. The admin's own field stays free text — a
// caterer's question is not always one of four — so the count normalizes what
// it finds rather than trusting it to be one of these.
export const PLATE_OPTIONS = ["veg", "non-veg", "jain", "no preference"] as const;

// Folds a typed-in plate onto one of PLATE_OPTIONS. A guest picking from the
// RSVP page always lands exactly; a row typed in by hand, or imported from a
// spreadsheet someone else filled in, arrives as "Veg", "vegetarian", "Non
// Veg". Anything genuinely different (a "gluten free") is left for the caller
// to bucket as its own thing, and a blank stays blank.
export function normalizePlate(raw: string | null | undefined): string {
  const v = (raw || "").trim().toLowerCase().replace(/[\s_]+/g, " ");
  if (!v) return "";
  if (/^(veg|vegetarian|pure veg|veg only)$/.test(v)) return "veg";
  if (/^(non[- ]?veg(etarian)?|nonveg|non veg only)$/.test(v)) return "non-veg";
  if (/^(jain|jain veg)$/.test(v)) return "jain";
  if (/^(no preference|none|any|no pref|anything)$/.test(v)) return "no preference";
  return v;
}

// Every term in the query must appear somewhere in the row's own text.
export function filterRows<T>(rows: T[], query: string, fields: (row: T) => (string | null | undefined)[]): T[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return rows;
  return rows.filter((row) => {
    const hay = fields(row).filter(Boolean).join(" ").toLowerCase();
    return terms.every((t) => hay.includes(t));
  });
}

// A hotel/vendor "location" is free text — sometimes already a map URL that
// someone pasted, more often an address. Either way this turns it into
// something clickable.
export function mapsUrl(location: string): string {
  const t = location.trim();
  if (/^https?:\/\//i.test(t)) return t;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(t)}`;
}

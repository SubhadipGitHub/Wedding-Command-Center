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

export function whatsappUrl(digits: string, message: string) {
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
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

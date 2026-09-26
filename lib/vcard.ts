// Reading a phone's contact export (.vcf), with no dependency.
//
// Every phone can hand you this file and almost nothing agrees on how to write
// it, so the parser is deliberately forgiving. What it has to survive, in the
// order the bugs actually bite:
//
//   * **Photos.** A contact card with a picture carries it inline as base64,
//     folded over hundreds of lines. In a real export that's 95% of the file —
//     a 3 MB .vcf is usually 1,500 contacts and 1,400 thumbnails. Those lines
//     are dropped as they're read rather than joined and thrown away after,
//     which is the difference between instant and a locked-up tab.
//   * **Folding.** A long value continues on the next line, marked by a
//     leading space or tab (RFC 6350 §3.2).
//   * **Quoted-printable.** Android writes `=C3=A9` for anything non-ASCII,
//     and folds those values by ending the line with `=` and *not* indenting
//     the next one — so the standard unfolding rule misses it.
//   * **Missing FN.** vCard 2.1 doesn't require a formatted name, so a card
//     may only have the structured `N:family;given;middle;prefix;suffix`.
//
// What comes out is the small part the guest list cares about: a name, the
// phone numbers, and whatever else helps tell two people of the same name
// apart.

import { toWhatsAppDigits } from "./format";

export type ContactPhone = {
  /** As it was written in the file. */
  raw: string;
  /** `+919836000000` — what gets written to a guest's Contact field. */
  e164: string;
  /** "cell", "home", "work"… — blank when the file didn't say. */
  kind: string;
  /** Google marks a number this way when it's been superseded. */
  superseded: boolean;
};

export type PhoneContact = {
  /** Position in the file, so two contacts with one name stay distinguishable. */
  index: number;
  /** Display name: FN if the file has one, else built from N. */
  name: string;
  phones: ContactPhone[];
  emails: string[];
  /** Company, if any — often the only thing separating two people. */
  org: string;
  title: string;
  note: string;
};

/** Properties whose values are base64 blobs: skipped, continuation and all. */
const BINARY_PROPS = new Set(["PHOTO", "LOGO", "SOUND", "KEY"]);

const PHONE_KINDS = ["cell", "mobile", "home", "work", "main", "iphone", "other", "fax"];

/** `+919836000000`, using the same rules the WhatsApp links already apply —
 *  a bare ten-digit number is Indian, because that's this list's default. */
export function toE164(raw: string): string | null {
  const digits = toWhatsAppDigits(raw);
  return digits ? `+${digits}` : null;
}

/**
 * `=XX` escapes are *bytes*, not characters. Android writes every non-ASCII
 * name as quoted-printable UTF-8 — "Renée" is `Ren=C3=A9e`, and a Bengali name
 * is three bytes per letter — so the bytes are gathered first and decoded in
 * the card's CHARSET (UTF-8 when it doesn't say). Mapping each byte straight
 * to a character, as this once did, turned every such name into "RenÃ©e".
 * Bytes that aren't valid in that charset fall back to that old byte-wise
 * reading, so an odd file degrades to what it always was rather than failing.
 */
function decodeQuotedPrintable(s: string, charset = "utf-8") {
  const bytes: number[] = [];
  const utf8 = new TextEncoder();
  for (let i = 0; i < s.length; ) {
    const hex = s.slice(i + 1, i + 3);
    if (s[i] === "=" && /^[0-9A-Fa-f]{2}$/.test(hex)) {
      bytes.push(parseInt(hex, 16));
      i += 3;
      continue;
    }
    const ch = String.fromCodePoint(s.codePointAt(i)!);
    bytes.push(...utf8.encode(ch));
    i += ch.length;
  }
  try {
    return new TextDecoder(charset, { fatal: true }).decode(new Uint8Array(bytes));
  } catch {
    return s.replace(/=([0-9A-Fa-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
  }
}

function charsetOf(p: Prop) {
  const param = p.params.find((x) => x.startsWith("CHARSET="));
  return param ? param.slice("CHARSET=".length).toLowerCase() : "utf-8";
}

/** vCard 3.0 escapes `,` `;` and newlines inside a value. */
function unescapeValue(s: string) {
  return s.replace(/\\([,;\\nN])/g, (_, c) => (c === "n" || c === "N" ? "\n" : c));
}

/** One `KEY;PARAM=x:value` line, split into the three parts that matter. */
type Prop = { name: string; params: string[]; value: string };

function splitProp(line: string): Prop | null {
  const colon = line.indexOf(":");
  if (colon < 0) return null;
  const head = line.slice(0, colon);
  const parts = head.split(";");
  return {
    name: (parts[0] || "").toUpperCase().replace(/^ITEM\d+\./, ""),
    params: parts.slice(1).map((p) => p.toUpperCase()),
    value: line.slice(colon + 1),
  };
}

function hasParam(p: Prop, needle: string) {
  return p.params.some((x) => x.includes(needle));
}

/**
 * Group a file's lines into one array of property lines per card, resolving
 * both kinds of continuation and dropping photo data as it goes.
 */
function readCards(text: string): string[][] {
  const lines = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  const cards: string[][] = [];
  let current: string[] | null = null;
  // Set while the previous line was quoted-printable and ended with `=`, which
  // means the value carries on unindented.
  let qpOpen = false;
  // Set while we're inside a photo, so its continuation lines go nowhere.
  let inBinary = false;

  for (const line of lines) {
    const folded = line.startsWith(" ") || line.startsWith("\t");

    if (folded || qpOpen) {
      if (inBinary || !current || current.length === 0) {
        // A photo's continuation, or a stray fold before any property.
        if (qpOpen) qpOpen = /=$/.test(line);
        continue;
      }
      const piece = folded ? line.slice(1) : line;
      if (qpOpen) {
        current[current.length - 1] = current[current.length - 1].replace(/=$/, "") + piece;
        qpOpen = /=$/.test(piece);
      } else {
        current[current.length - 1] += piece;
      }
      continue;
    }

    inBinary = false;
    const trimmed = line.trim();
    if (/^BEGIN:VCARD$/i.test(trimmed)) {
      current = [];
      continue;
    }
    if (/^END:VCARD$/i.test(trimmed)) {
      if (current) cards.push(current);
      current = null;
      continue;
    }
    if (!current || !trimmed) continue;

    const prop = splitProp(line);
    if (!prop) continue;
    if (BINARY_PROPS.has(prop.name)) {
      inBinary = true;
      continue;
    }
    current.push(line);
    if (hasParam(prop, "QUOTED-PRINTABLE") && /=$/.test(line)) qpOpen = true;
  }

  return cards;
}

/** `N:Das;Rina;;Dr.;` → "Rina Das". Prefix and suffix are left off: they read
 *  as part of the name on a guest list and get in the way of matching. */
function nameFromStructured(value: string) {
  const [family = "", given = "", middle = ""] = value.split(";");
  return [given, middle, family]
    .map((p) => p.trim())
    .filter(Boolean)
    .join(" ");
}

function phoneKind(p: Prop) {
  for (const param of p.params) {
    for (const kind of PHONE_KINDS) {
      if (param.includes(kind.toUpperCase())) return kind === "mobile" ? "cell" : kind;
    }
  }
  return "";
}

export function parseVCards(text: string): PhoneContact[] {
  const out: PhoneContact[] = [];

  readCards(text).forEach((card) => {
    let fn = "";
    let structured = "";
    const contact: PhoneContact = {
      index: out.length,
      name: "",
      phones: [],
      emails: [],
      org: "",
      title: "",
      note: "",
    };

    card.forEach((line) => {
      const p = splitProp(line);
      if (!p) return;
      let value = p.value;
      if (hasParam(p, "QUOTED-PRINTABLE")) value = decodeQuotedPrintable(value, charsetOf(p));
      value = unescapeValue(value).trim();
      if (!value) return;

      switch (p.name) {
        case "FN":
          fn = value;
          break;
        case "N":
          structured = value;
          break;
        case "TEL": {
          const e164 = toE164(value);
          if (!e164) return; // "ask her sister", a 4-digit short code, etc.
          if (contact.phones.some((x) => x.e164 === e164)) return;
          contact.phones.push({
            raw: value,
            e164,
            kind: phoneKind(p),
            superseded: hasParam(p, "X-OBSOLETE"),
          });
          break;
        }
        case "EMAIL":
          if (!hasParam(p, "X-OBSOLETE") && !contact.emails.includes(value)) contact.emails.push(value);
          break;
        case "ORG":
          // `ORG:Acme;Sales` — the unit after the semicolon is rarely useful here.
          contact.org = value.split(";")[0].trim();
          break;
        case "TITLE":
          contact.title = value;
          break;
        case "NOTE":
          contact.note = value;
          break;
      }
    });

    contact.name = fn || nameFromStructured(structured);
    // A card with neither a name nor a number is a vCard the phone wrote for
    // its own bookkeeping; there's nothing on it to import.
    if (!contact.name && contact.phones.length === 0) return;
    out.push(contact);
  });

  return out;
}

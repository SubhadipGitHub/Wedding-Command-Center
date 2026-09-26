import { describe, expect, it } from "vitest";
import { parseVCards, toE164 } from "./vcard";

const card = (...lines: string[]) => ["BEGIN:VCARD", "VERSION:3.0", ...lines, "END:VCARD"].join("\r\n");

describe("toE164", () => {
  it("normalises the way the WhatsApp links do", () => {
    expect(toE164("98360 00000")).toBe("+919836000000");
    expect(toE164("+44 7700 900123")).toBe("+447700900123");
    expect(toE164("100")).toBeNull();
  });
});

describe("parseVCards", () => {
  it("reads a name, numbers, email and organisation", () => {
    const [c] = parseVCards(
      card("FN:Rina Das", "TEL;TYPE=CELL:98360 00000", "TEL;TYPE=WORK:+91 33 2222 3333", "EMAIL:rina@example.com", "ORG:Acme;Sales")
    );
    expect(c.name).toBe("Rina Das");
    expect(c.phones.map((p) => [p.e164, p.kind])).toEqual([
      ["+919836000000", "cell"],
      ["+913322223333", "work"],
    ]);
    expect(c.emails).toEqual(["rina@example.com"]);
    expect(c.org).toBe("Acme");
  });

  it("unfolds a line continued with a leading space", () => {
    const [c] = parseVCards(card("FN:Arnab Kumar", " Sen", "TEL:9836000001"));
    expect(c.name).toBe("Arnab KumarSen");
  });

  it("decodes quoted-printable, including an unindented soft line break", () => {
    const [c] = parseVCards(
      ["BEGIN:VCARD", "VERSION:2.1", "FN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:Ren=C3=A9e =", "Das", "TEL:9836000002", "END:VCARD"].join("\n")
    );
    expect(c.name).toBe("Renée Das");
    expect(c.phones).toHaveLength(1);
  });

  it("decodes a Bengali name an Android phone wrote as quoted-printable UTF-8", () => {
    // "সুমিতা দত্ত", byte by byte, the way Android's vCard 2.1 export writes it.
    const qp = Array.from(new TextEncoder().encode("সুমিতা দত্ত"))
      .map((b) => "=" + b.toString(16).toUpperCase().padStart(2, "0"))
      .join("");
    const [c] = parseVCards(
      ["BEGIN:VCARD", "VERSION:2.1", `FN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:${qp}`, "TEL:9836000008", "END:VCARD"].join("\n")
    );
    expect(c.name).toBe("সুমিতা দত্ত");
  });

  it("rebuilds a name from N when there is no FN (vCard 2.1)", () => {
    const [c] = parseVCards(["BEGIN:VCARD", "VERSION:2.1", "N:Das;Rina;;Dr.;", "TEL:9836000003", "END:VCARD"].join("\n"));
    expect(c.name).toBe("Rina Das");
  });

  it("throws photo data away, continuation lines and all", () => {
    const [c] = parseVCards(
      card("FN:With Photo", "PHOTO;ENCODING=b;TYPE=JPEG:/9j/4AAQSkZJRgABAQ", " AAAAAAAAAAAAAAAAAAAAAAAA", " BBBBBBBBBBBBBBBBBBBBBBBB", "TEL:9836000004")
    );
    expect(c.name).toBe("With Photo");
    expect(c.phones.map((p) => p.e164)).toEqual(["+919836000004"]);
  });

  it("drops unusable and repeated numbers, and flags superseded ones", () => {
    const [c] = parseVCards(
      card("FN:Numbers", "TEL:ask her sister", "TEL:9836000005", "TEL:+91 98360 00005", "TEL;X-OBSOLETE=TRUE:9836000006")
    );
    expect(c.phones.map((p) => [p.e164, p.superseded])).toEqual([
      ["+919836000005", false],
      ["+919836000006", true],
    ]);
  });

  it("unescapes vCard 3.0 commas and semicolons", () => {
    const [c] = parseVCards(card("FN:Das\\, Rina", "NOTE:Cousin\\; lives in Pune", "TEL:9836000007"));
    expect(c.name).toBe("Das, Rina");
    expect(c.note).toBe("Cousin; lives in Pune");
  });

  it("skips a card with neither a name nor a number", () => {
    expect(parseVCards(card("NOTE:bookkeeping")) ).toEqual([]);
  });

  it("numbers the contacts it keeps in file order", () => {
    const out = parseVCards([card("FN:One", "TEL:9836000010"), card("NOTE:x"), card("FN:Two")].join("\r\n"));
    expect(out.map((c) => [c.index, c.name])).toEqual([
      [0, "One"],
      [1, "Two"],
    ]);
  });
});

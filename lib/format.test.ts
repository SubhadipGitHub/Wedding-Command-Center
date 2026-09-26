import { describe, expect, it } from "vitest";
import { derivePaymentStatus, filterRows, normalizePlate, toWhatsAppDigits, whatsappUrl } from "./format";

describe("toWhatsAppDigits", () => {
  it("reads a bare ten-digit number as Indian", () => {
    expect(toWhatsAppDigits("98360 00000")).toBe("919836000000");
    expect(toWhatsAppDigits("09836000000")).toBe("919836000000");
    expect(toWhatsAppDigits("+91 98360-00000")).toBe("919836000000");
    expect(toWhatsAppDigits("0919836000000")).toBe("919836000000");
  });

  it("keeps a foreign number as written", () => {
    expect(toWhatsAppDigits("+44 7700 900123")).toBe("447700900123");
  });

  it("refuses what isn't a phone number", () => {
    expect(toWhatsAppDigits("ask her sister")).toBeNull();
    expect(toWhatsAppDigits("12345")).toBeNull();
    expect(toWhatsAppDigits("")).toBeNull();
    expect(toWhatsAppDigits(null)).toBeNull();
  });
});

describe("whatsappUrl", () => {
  it("opens the contact picker when there is no number", () => {
    expect(whatsappUrl(null, "Hi & welcome")).toBe("https://wa.me/?text=Hi%20%26%20welcome");
  });
});

describe("normalizePlate", () => {
  it("folds the common spellings", () => {
    expect(normalizePlate("Pure Veg")).toBe("veg");
    expect(normalizePlate("non_veg")).toBe("non-veg");
    expect(normalizePlate("NonVeg")).toBe("non-veg");
    expect(normalizePlate("Jain veg")).toBe("jain");
    expect(normalizePlate("no pref")).toBe("no preference");
  });

  it("leaves anything else as typed (lower-cased) and a blank blank", () => {
    expect(normalizePlate("Gluten  Free")).toBe("gluten free");
    expect(normalizePlate("   ")).toBe("");
  });
});

describe("derivePaymentStatus", () => {
  it("reads paid, partial and pending from the amounts", () => {
    expect(derivePaymentStatus(1000, 0)).toBe("pending");
    expect(derivePaymentStatus(1000, 400)).toBe("partial");
    expect(derivePaymentStatus(1000, 1000)).toBe("paid");
  });
});

describe("filterRows", () => {
  const rows = [
    { name: "Rina Das", city: "Kolkata" },
    { name: "Arnab Sen", city: "Delhi" },
  ];
  const fields = (r: (typeof rows)[number]) => [r.name, r.city];

  it("needs every term, anywhere in the row", () => {
    expect(filterRows(rows, "das kol", fields)).toEqual([rows[0]]);
    expect(filterRows(rows, "das delhi", fields)).toEqual([]);
  });

  it("returns everything for a blank query", () => {
    expect(filterRows(rows, "   ", fields)).toBe(rows);
  });
});

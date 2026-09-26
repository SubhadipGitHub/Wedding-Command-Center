import { describe, expect, it } from "vitest";
import { confidentLinks, isConfidentMatch, preferredPhone, scoreNames, suggestGuests } from "./contactMatch";
import type { PhoneContact } from "./vcard";

function contact(index: number, name: string, numbers: string[] = ["+919836000000"]): PhoneContact {
  return {
    index,
    name,
    phones: numbers.map((e164) => ({ raw: e164, e164, kind: "", superseded: false })),
    emails: [],
    org: "",
    title: "",
    note: "",
  };
}

describe("scoreNames", () => {
  it("scores an exact match highest, ignoring honorifics, case and accents", () => {
    expect(scoreNames("Rina Das", "Dr. rina  DAS")?.reason).toBe("exact");
    expect(scoreNames("Renee Das", "Renée Das")?.reason).toBe("exact");
  });

  it("lets a contact carry a label after the guest's name", () => {
    const s = scoreNames("Alok Kumar", "Alok Kumar Oracle");
    expect(s?.reason).toBe("contains");
    expect(s?.score).toBe(92);
  });

  it("is weaker when only a first name is shared", () => {
    expect(scoreNames("Arnab", "Arnab Office")?.reason).toBe("first-name");
    expect(scoreNames("Arnab Sen", "Arnab Ghosh")?.reason).toBe("shared");
  });

  it("catches a misspelling", () => {
    expect(scoreNames("Subhagato", "Subhagata")?.reason).toBe("spelling");
  });

  it("returns nothing for unrelated names", () => {
    expect(scoreNames("Rina Das", "Mukul Bansal")).toBeNull();
  });
});

describe("isConfidentMatch", () => {
  it("needs a whole-name match clear of the runner-up", () => {
    const guests = [
      { id: "g1", name: "Alok Kumar" },
      { id: "g2", name: "Rina Das" },
    ];
    expect(isConfidentMatch(suggestGuests(contact(0, "Alok Kumar Oracle"), guests))).toBe(true);
    expect(isConfidentMatch(suggestGuests(contact(0, "Arnab"), [{ id: "g", name: "Arnab Sen" }]))).toBe(false);
  });
});

describe("confidentLinks", () => {
  const guests = [
    { id: "alok", name: "Alok Kumar" },
    { id: "rina", name: "Rina Das" },
  ];

  it("ticks a contact and a guest that are each other's only good answer", () => {
    const picked = confidentLinks([contact(0, "Rina Das")], guests);
    expect(picked.get(0)).toEqual({ kind: "link", guestId: "rina" });
  });

  it("leaves a guest claimed by two confident contacts for a person to decide", () => {
    const picked = confidentLinks([contact(0, "Alok Kumar"), contact(1, "Alok Kumar Oracle"), contact(2, "Rina Das")], guests);
    expect(picked.has(0)).toBe(false);
    expect(picked.has(1)).toBe(false);
    expect(picked.get(2)).toEqual({ kind: "link", guestId: "rina" });
  });

  it("doesn't tick a contact with no number to link", () => {
    expect(confidentLinks([contact(0, "Rina Das", [])], guests).size).toBe(0);
  });
});

describe("preferredPhone", () => {
  it("prefers a current number over a superseded one", () => {
    const c = contact(0, "X");
    c.phones = [
      { raw: "a", e164: "+911", kind: "", superseded: true },
      { raw: "b", e164: "+912", kind: "", superseded: false },
    ];
    expect(preferredPhone(c)?.e164).toBe("+912");
  });
});

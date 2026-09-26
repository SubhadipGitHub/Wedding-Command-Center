import { describe, expect, it } from "vitest";
import {
  formatStayDate,
  groupByArrivalDay,
  hotelLinkMessage,
  mealTally,
  nightsOf,
  seenState,
  type ArrivalParty,
} from "./arrivals";

function party(name: string, over: Partial<ArrivalParty> = {}): ArrivalParty {
  return {
    name,
    check_in: "2026-12-10",
    check_out: "2026-12-14",
    people: 2,
    rooms: [{ room: "Room 1", people: 2, first_night: "2026-12-10", last_night: "2026-12-13" }],
    notes: [],
    members: [{ name, people: 2, meal: null, confirmed: true }],
    ...over,
  };
}

describe("nightsOf", () => {
  it("counts nights from check-in to the morning they leave", () => {
    expect(nightsOf(party("A"))).toBe(4);
    expect(nightsOf({ check_in: "2026-12-12", check_out: "2026-12-13" })).toBe(1);
  });
});

describe("groupByArrivalDay", () => {
  it("groups by check-in, earliest first, and totals each day", () => {
    const days = groupByArrivalDay([
      party("Late", { check_in: "2026-12-11", people: 3 }),
      party("Early A", { people: 2 }),
      party("Early B", { people: 4, rooms: [{ room: "Room 2", people: 3, first_night: "2026-12-10", last_night: "2026-12-13" }, { room: "Room 3", people: 1, first_night: "2026-12-10", last_night: "2026-12-13" }] }),
    ]);
    expect(days.map((d) => [d.date, d.parties.length, d.people, d.rooms])).toEqual([
      ["2026-12-10", 2, 6, 3],
      ["2026-12-11", 1, 3, 1],
    ]);
  });

  it("is empty for an empty list", () => {
    expect(groupByArrivalDay([])).toEqual([]);
  });
});

describe("mealTally", () => {
  it("counts people per plate, folding spellings together, with not-said last", () => {
    const t = mealTally([
      party("A", { members: [{ name: "A", people: 3, meal: "Vegetarian", confirmed: true }] }),
      party("B", {
        members: [
          { name: "B1", people: 1, meal: "veg", confirmed: true },
          { name: "B2", people: 2, meal: null, confirmed: false },
          { name: "B3", people: 1, meal: "Non Veg", confirmed: true },
        ],
      }),
    ]);
    expect(t).toEqual([
      { bucket: "veg", people: 4 },
      { bucket: "non-veg", people: 1 },
      { bucket: "not said", people: 2 },
    ]);
  });
});

describe("seenState", () => {
  it("tells never-opened from up to date from changed since", () => {
    expect(seenState({ seen_at: null, seen_fingerprint: null, fingerprint: "a" })).toBe("never");
    expect(seenState({ seen_at: "2026-12-01T10:00:00Z", seen_fingerprint: "a", fingerprint: "a" })).toBe("current");
    expect(seenState({ seen_at: "2026-12-01T10:00:00Z", seen_fingerprint: "a", fingerprint: "b" })).toBe("changed");
  });
});

describe("formatStayDate", () => {
  it("reads like a front-desk diary", () => {
    expect(formatStayDate("2026-12-10")).toBe("Thu, 10 Dec");
  });
});

describe("hotelLinkMessage", () => {
  it("puts the link on its own line and says it stays current", () => {
    const msg = hotelLinkMessage({ hotel: "Merlin", wedding: "Subhadip & Sneha", link: "https://example.com/arrivals/x" });
    const lines = msg.split("\n");
    expect(lines[0]).toBe("Hello Merlin team,");
    expect(lines).toContain("https://example.com/arrivals/x");
    expect(msg).toContain("for the wedding (Subhadip & Sneha)");
    expect(msg).toMatch(/updates by itself/);
  });
});

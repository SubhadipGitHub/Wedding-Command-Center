import { describe, expect, it } from "vitest";
import { addDaysISO, dateRangeISO, daysBetweenISO } from "./dates";

describe("addDaysISO", () => {
  it("crosses month and year ends", () => {
    expect(addDaysISO("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDaysISO("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDaysISO("2028-02-28", 1)).toBe("2028-02-29");
  });
});

describe("dateRangeISO", () => {
  it("is inclusive at both ends", () => {
    expect(dateRangeISO("2026-12-10", "2026-12-13")).toEqual([
      "2026-12-10",
      "2026-12-11",
      "2026-12-12",
      "2026-12-13",
    ]);
  });

  it("is empty when the end comes first", () => {
    expect(dateRangeISO("2026-12-13", "2026-12-10")).toEqual([]);
  });

  it("stops at 60 days, so a mistyped year can't draw thousands of columns", () => {
    expect(dateRangeISO("2026-12-10", "2036-12-10")).toHaveLength(60);
  });
});

describe("daysBetweenISO", () => {
  it("counts whole days, negative into the past", () => {
    expect(daysBetweenISO("2026-09-26", "2026-12-10")).toBe(75);
    expect(daysBetweenISO("2026-12-10", "2026-12-09")).toBe(-1);
  });
});

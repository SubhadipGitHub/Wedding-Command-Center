import { describe, expect, it } from "vitest";
import { stayDateErrors, stayWindowLine } from "./stay";

const win = { from: "2026-12-08", to: "2026-12-16" };

describe("stayWindowLine", () => {
  it("names both ends, with the month once when it's shared", () => {
    expect(stayWindowLine("2026-12-08", "2026-12-16")).toBe("We can host you from 8 to 16 December.");
    expect(stayWindowLine("2026-11-30", "2026-12-02")).toBe("We can host you from 30 November to 2 December.");
  });
  it("handles a window open on one side, and none", () => {
    expect(stayWindowLine("2026-12-08", null)).toBe("We can host you from 8 December.");
    expect(stayWindowLine(null, "2026-12-16")).toBe("We can host you until 16 December.");
    expect(stayWindowLine(null, null)).toBeNull();
  });
});

describe("stayDateErrors", () => {
  it("says nothing when no room is wanted", () => {
    expect(stayDateErrors({ wantsRoom: false, arrival: "", departure: "", ...win })).toEqual({ arrival: null, departure: null });
  });

  it("asks for both dates", () => {
    const e = stayDateErrors({ wantsRoom: true, arrival: "", departure: "", ...win });
    expect(e.arrival).toMatch(/when you arrive/);
    expect(e.departure).toMatch(/when you leave/);
  });

  it("catches leaving before arriving", () => {
    const e = stayDateErrors({ wantsRoom: true, arrival: "2026-12-12", departure: "2026-12-10", ...win });
    expect(e).toEqual({ arrival: null, departure: "That's before the day you arrive." });
  });

  it("accepts the window's own edges", () => {
    expect(stayDateErrors({ wantsRoom: true, arrival: "2026-12-08", departure: "2026-12-16", ...win })).toEqual({
      arrival: null,
      departure: null,
    });
  });

  it("names the window for a date outside it", () => {
    const e = stayDateErrors({ wantsRoom: true, arrival: "2026-12-07", departure: "2026-12-17", ...win });
    expect(e.arrival).toBe("We can host you from 8 to 16 December.");
    expect(e.departure).toBe("We can host you from 8 to 16 December.");
  });

  it("leaves an open window unbounded", () => {
    expect(stayDateErrors({ wantsRoom: true, arrival: "2026-01-01", departure: "2027-01-01", from: null, to: null })).toEqual({
      arrival: null,
      departure: null,
    });
  });
});

import { describe, expect, it } from "vitest";
import { MIN_COL_WIDTH, clampWidth, isStoredWidths, resolveWidths, type ColumnSpec } from "./useColumnWidths";

const cols: ColumnSpec[] = [
  { key: "select", label: "", width: 40, min: 40, resizable: false },
  { key: "name", label: "Guest", width: 220, min: 140 },
  { key: "notes", label: "Notes", width: 180 },
];

describe("resolveWidths", () => {
  it("uses the defaults when nothing is stored", () => {
    expect(resolveWidths(cols, {})).toEqual({ select: 40, name: 220, notes: 180 });
  });

  it("takes stored widths and drops columns that no longer exist", () => {
    expect(resolveWidths(cols, { name: 300, gone: 500 })).toEqual({ select: 40, name: 300, notes: 180 });
  });

  it("raises a stored width under the floor", () => {
    expect(resolveWidths(cols, { name: 20, notes: 10 })).toEqual({ select: 40, name: 140, notes: MIN_COL_WIDTH });
  });

  it("ignores a stored width on a fixed column", () => {
    expect(resolveWidths(cols, { select: 400 }).select).toBe(40);
  });
});

describe("clampWidth", () => {
  it("keeps a width between the floor and 1200", () => {
    expect(clampWidth(cols[1], 50)).toBe(140);
    expect(clampWidth(cols[1], 5000)).toBe(1200);
    expect(clampWidth(cols[2], 250.6)).toBe(251);
  });
});

describe("isStoredWidths", () => {
  it("accepts a flat map of numbers only", () => {
    expect(isStoredWidths({ a: 1, b: 2 })).toBe(true);
    expect(isStoredWidths({})).toBe(true);
    expect(isStoredWidths({ a: "1" })).toBe(false);
    expect(isStoredWidths([1, 2])).toBe(false);
    expect(isStoredWidths(null)).toBe(false);
    expect(isStoredWidths({ a: Number.NaN })).toBe(false);
  });
});

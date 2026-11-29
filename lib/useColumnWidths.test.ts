import { describe, expect, it } from "vitest";
import { MIN_COL_WIDTH, clampWidth, isHideable, isStoredHidden, isStoredWidths, resolveWidths, visibleColumns, type ColumnSpec } from "./useColumnWidths";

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

describe("visibleColumns", () => {
  const withName: ColumnSpec[] = [
    { key: "select", label: "", width: 40, resizable: false },
    { key: "name", label: "Guest", width: 220, hideable: false },
    { key: "notes", label: "Notes", width: 180 },
    { key: "plate", label: "Plate", width: 100 },
  ];

  it("drops the hidden columns and keeps the rest in order", () => {
    expect(visibleColumns(withName, new Set(["notes"])).map((c) => c.key)).toEqual(["select", "name", "plate"]);
  });

  it("never hides a column that can't be hidden, nor a checkbox", () => {
    expect(visibleColumns(withName, new Set(["name", "select"])).map((c) => c.key)).toEqual(["select", "name", "notes", "plate"]);
  });

  it("ignores keys for columns that no longer exist", () => {
    expect(visibleColumns(withName, new Set(["gone"]))).toHaveLength(4);
  });

  it("knows what storage may hold", () => {
    expect(isStoredHidden(["a", "b"])).toBe(true);
    expect(isStoredHidden([1])).toBe(false);
    expect(isStoredHidden({ a: 1 })).toBe(false);
    expect(isHideable({ key: "x", label: "", width: 1, resizable: false })).toBe(false);
    expect(isHideable({ key: "x", label: "", width: 1 })).toBe(true);
  });
});

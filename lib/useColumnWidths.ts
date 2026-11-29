import type React from "react";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { useStickyState } from "./sticky";

// Column widths a person has dragged a table to, remembered per browser.
//
// The Guests and Vendors tables run to a dozen columns, and which of them
// deserve the room is a matter of taste. One organiser wants the Events column
// wide, another never reads it. So every column has a default and a floor, and
// whatever someone drags is kept in localStorage under `deck.cols.<table>`,
// like the theme and the open tab.
//
// Columns can also be hidden, per person: which ones somebody wants out of the
// way is theirs, not the browser's, so that list is stored under
// `deck.cols.hidden.<userId>.<table>` — two organisers sharing a laptop each
// get their own. A column can also be *forced* off by the caller (a
// coordinator never sees a money column); a forced column isn't offered in
// the Columns menu at all.

export type ColumnSpec = {
  key: string;
  label: string;
  /** Width in px before anyone has dragged it. */
  width: number;
  /** Floor in px. Defaults to MIN_COL_WIDTH. */
  min?: number;
  /** False for a column with nothing to resize, such as a checkbox. */
  resizable?: boolean;
  /** False for a column that can't be hidden: the row's name, its checkbox,
      its actions. Defaults to true, except for non-resizable columns. */
  hideable?: boolean;
};

/** Whether a column may be switched off from the Columns menu. */
export function isHideable(c: ColumnSpec): boolean {
  return c.hideable ?? c.resizable !== false;
}

/** What hidden-column storage may hold: a list of column keys. */
export function isStoredHidden(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((k) => typeof k === "string");
}

/**
 * The columns to draw, in order. A stored key for a column that no longer
 * exists is ignored, and a column that can't be hidden is always drawn, so a
 * stale or hand-edited value can't take away a row's name or its actions.
 */
export function visibleColumns(columns: ColumnSpec[], hidden: ReadonlySet<string>): ColumnSpec[] {
  return columns.filter((c) => !hidden.has(c.key) || !isHideable(c));
}

export const MIN_COL_WIDTH = 64;

export type StoredWidths = Record<string, number>;

/** What storage may hold: a flat map of numbers. Anything else is ignored. */
export function isStoredWidths(v: unknown): v is StoredWidths {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  return Object.values(v as Record<string, unknown>).every((n) => typeof n === "number" && Number.isFinite(n));
}

/**
 * The widths to draw, one per column, in column order.
 *
 * A stored width for a column that no longer exists is dropped, and a column
 * with nothing stored gets its default, so renaming or adding a column never
 * strands anyone on a broken layout. A stored width under the floor, from an
 * older floor or an edited value, is raised to it.
 */
export function resolveWidths(columns: ColumnSpec[], stored: StoredWidths): StoredWidths {
  const out: StoredWidths = {};
  for (const c of columns) {
    const floor = c.min ?? MIN_COL_WIDTH;
    const saved = c.resizable === false ? undefined : stored[c.key];
    out[c.key] = Math.round(Math.max(floor, saved ?? c.width));
  }
  return out;
}

export function clampWidth(column: ColumnSpec, width: number): number {
  return Math.round(Math.max(column.min ?? MIN_COL_WIDTH, Math.min(width, 1200)));
}

const NOTHING_STORED: StoredWidths = {};
const NOTHING_HIDDEN: string[] = [];

export type ColumnOptions = {
  /** Whose hidden-column choice to read and keep. Null keeps it for this
      session only (nobody signed in yet). */
  userId?: string | null;
  /** Keys that are off regardless of the person's choice, and not offered. */
  forced?: readonly string[];
};

export function useColumnWidths(table: string, columns: ColumnSpec[], options: ColumnOptions = {}) {
  const [stored, setStored] = useStickyState<StoredWidths>(`deck.cols.${table}`, NOTHING_STORED, isStoredWidths);
  const [storedHidden, setStoredHidden] = useStickyState<string[]>(
    options.userId ? `deck.cols.hidden.${options.userId}.${table}` : null,
    NOTHING_HIDDEN,
    isStoredHidden
  );
  const forcedKey = (options.forced ?? []).join("|");
  const hidden = useMemo(() => {
    const set = new Set(storedHidden);
    for (const k of forcedKey ? forcedKey.split("|") : []) set.add(k);
    return set as ReadonlySet<string>;
  }, [storedHidden, forcedKey]);
  const visible = useMemo(() => visibleColumns(columns, hidden), [columns, hidden]);
  const visibleKeys = useMemo(() => new Set(visible.map((c) => c.key)), [visible]);
  /** Whether a body cell for this column should be rendered. */
  const show = useCallback((key: string) => visibleKeys.has(key), [visibleKeys]);
  /** The columns the person may switch on and off. */
  const choosable = useMemo(
    () => columns.filter((c) => isHideable(c) && !(options.forced ?? []).includes(c.key)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [columns, forcedKey]
  );
  const hiddenCount = useMemo(() => choosable.filter((c) => storedHidden.includes(c.key)).length, [choosable, storedHidden]);
  const toggle = useCallback(
    (key: string) =>
      setStoredHidden((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key])),
    [setStoredHidden]
  );
  const showAll = useCallback(() => setStoredHidden([]), [setStoredHidden]);

  const widths = useMemo(() => resolveWidths(columns, stored), [columns, stored]);
  const total = useMemo(() => visible.reduce((sum, c) => sum + widths[c.key], 0), [visible, widths]);

  const byKey = useMemo(() => Object.fromEntries(columns.map((c) => [c.key, c])), [columns]);

  const setWidth = useCallback(
    (key: string, width: number) => {
      const col = byKey[key];
      if (!col || col.resizable === false) return;
      setStored((prev) => ({ ...prev, [key]: clampWidth(col, width) }));
    },
    [byKey, setStored]
  );

  // The drag in progress, if any. Kept in a ref: a pointermove is not a render.
  const drag = useRef<{ key: string; startX: number; startWidth: number } | null>(null);
  const cleanup = useRef<(() => void) | null>(null);

  const startResize = useCallback(
    (key: string, e: React.PointerEvent) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      drag.current = { key, startX: e.clientX, startWidth: widths[key] };
      document.body.classList.add("is-col-resizing");
      const move = (ev: PointerEvent) => {
        const d = drag.current;
        if (!d) return;
        setWidth(d.key, d.startWidth + (ev.clientX - d.startX));
      };
      const up = () => {
        drag.current = null;
        document.body.classList.remove("is-col-resizing");
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        window.removeEventListener("pointercancel", up);
        cleanup.current = null;
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", up);
      cleanup.current = up;
    },
    [widths, setWidth]
  );

  // A table unmounted mid-drag (a tab switch from the keyboard) must not leave
  // listeners or the resizing cursor behind.
  useEffect(() => () => cleanup.current?.(), []);

  const nudge = useCallback((key: string, delta: number) => setWidth(key, widths[key] + delta), [widths, setWidth]);

  const resetOne = useCallback(
    (key: string) =>
      setStored((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      }),
    [setStored]
  );

  const reset = useCallback(() => setStored({}), [setStored]);

  return {
    widths,
    total,
    startResize,
    nudge,
    resetOne,
    reset,
    hidden,
    visible,
    visibleCount: visible.length,
    show,
    choosable,
    hiddenCount,
    toggle,
    showAll,
  };
}

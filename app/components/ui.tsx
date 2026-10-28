"use client";

import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, ChevronLeft, ChevronRight, Info, Search, X } from "lucide-react";
import { btnGhost, card, input, td } from "../../lib/ui";

// Shared UI components for the Command Deck.
//
// The inline *styles* already live in lib/ui.ts; these are the components built
// on them. They lived inside app/page.tsx until the transport module needed the
// same modals, tables, pagers and search boxes on the Transport tab - moved
// here rather than duplicated, behaviour unchanged.

// Compact search box used above every long table. Filtering is plain
// case-insensitive substring matching over a row's own text, so a search for
// "lakeside" or "9836" behaves the way anyone would expect.
export function SearchInput({
  value,
  onChange,
  placeholder,
  width = 220,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  width?: number;
}) {
  return (
    <div style={{ position: "relative", display: "inline-flex", alignItems: "center" }}>
      <Search size={14} color="var(--color-text-faint)" style={{ position: "absolute", left: 9, pointerEvents: "none" }} />
      <input
        style={{ ...input, paddingLeft: 29, paddingRight: value ? 28 : 10, width, maxWidth: "100%" }}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={placeholder}
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label="Clear search"
          style={{
            position: "absolute",
            right: 6,
            border: "none",
            background: "none",
            cursor: "pointer",
            display: "inline-flex",
            color: "var(--color-text-faint)",
            padding: 2,
          }}
        >
          <X size={13} />
        </button>
      )}
    </div>
  );
}

// Shown in place of a table body when a search filters everything out.
export function NoMatches({ colSpan, query }: { colSpan: number; query: string }) {
  return (
    <tr>
      <td style={{ ...td, color: "var(--color-text-muted)" }} colSpan={colSpan}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <Search size={14} />
          Nothing matches “{query}”.
        </span>
      </td>
    </tr>
  );
}

// Most callers put this in a `space-between` row beside a search box and an
// action button. `flex: 1 1 260px` is what makes that row *wrap* on a narrow
// screen instead of crushing the heading into a one-word-per-line column —
// the basis is the width below which it takes a line of its own.
export function SectionHeader({
  icon: Icon,
  title,
  help,
}: {
  // Widened from `{ size?: number }` so the icon can be told not to shrink;
  // every caller passes a lucide icon, which takes both.
  icon: React.ComponentType<{ size?: number; style?: React.CSSProperties }>;
  title: string;
  help?: string;
}) {
  const [helpOpen, setHelpOpen] = useState(false);
  const helpId = useId();
  return (
    <div style={{ marginBottom: 4, flex: "1 1 260px", minWidth: 0 }}>
      <h2 style={{ fontSize: 17, margin: 0, display: "flex", alignItems: "center", gap: 8, fontFamily: "var(--font-heading)" }}>
        <Icon size={18} style={{ flexShrink: 0 }} />
        {title}
        {/* Only ever on a phone — see .section-header-info in globals.css.
            These paragraphs run to three or four lines each and there is one
            over every table in the deck, so on a phone they sat between the
            heading and the thing being explained. */}
        {help && (
          <button
            type="button"
            className="section-header-info"
            aria-expanded={helpOpen}
            aria-controls={helpId}
            aria-label={helpOpen ? `Hide help for ${title}` : `Show help for ${title}`}
            onClick={() => setHelpOpen((o) => !o)}
          >
            <Info size={13} />
          </button>
        )}
      </h2>
      {help && (
        <p
          id={helpId}
          className={"section-header-help" + (helpOpen ? " open" : "")}
          style={{ fontSize: 12.5, color: "var(--color-text-muted)", margin: "4px 0 0", lineHeight: 1.55 }}
        >
          {help}
        </p>
      )}
    </div>
  );
}

// Everything inside the panel that Tab can land on, in DOM order. `:not([disabled])`
// earns its place: a modal footer's submit button is routinely disabled while a
// save is in flight, and the cycle has to step over it rather than stop dead.
const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Centered on desktop, bottom-sheet on mobile (see .modal-overlay/.modal-panel
// in globals.css). Esc closes; clicking the backdrop closes; clicking inside
// the panel does not.
//
// It is a real dialog to assistive tech — `role="dialog"` + `aria-modal` +
// `aria-labelledby` on the heading — and it keeps Tab inside itself. Without the
// trap, tabbing off the last field walked into the page *behind* the overlay,
// where a screen reader would read a form the user cannot see and a sighted
// keyboard user would lose the focus ring entirely.
export function Modal({
  open,
  onClose,
  title,
  icon: Icon,
  children,
  footer,
  maxWidth = 640,
  className,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  icon: React.ComponentType<{ size?: number }>;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidth?: number;
  /** Extra class on the panel, for a surface that dresses its dialogs differently. */
  className?: string;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  // Whatever had focus before the dialog opened, so closing hands it back to the
  // button that opened it instead of dropping it on <body> — which would send
  // the next Tab to the top of the page.
  const returnFocusTo = useRef<HTMLElement | null>(null);
  // Recorded on mousedown: a text selection that starts inside the panel and
  // releases over the backdrop must not read as "clicked outside".
  const pressedBackdrop = useRef(false);

  useEffect(() => {
    if (!open) return;
    returnFocusTo.current = document.activeElement as HTMLElement | null;
    // The panel carries tabIndex={-1} so this lands a screen reader on the
    // dialog's own title rather than leaving it out in the page behind.
    panelRef.current?.focus();
    return () => {
      const previous = returnFocusTo.current;
      if (previous && document.contains(previous)) previous.focus();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
        return;
      }
      if (e.key !== "Tab") return;
      const panel = panelRef.current;
      if (!panel) return;
      const active = document.activeElement;
      // A DropdownMenu opened from inside the dialog renders through a portal on
      // <body>, so it is outside the panel in the DOM while being inside it on
      // screen. Let it run its own focus.
      if (active instanceof Element && active.closest(".dropdown-menu")) return;
      const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (el) => el.offsetParent !== null || el === active
      );
      if (items.length === 0) {
        e.preventDefault();
        panel.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && (active === first || active === panel)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      } else if (active instanceof Node && !panel.contains(active)) {
        // Focus got out some other way — a click on the page behind, a round
        // trip through the browser chrome. Pull it back to the near end.
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="modal-overlay fade-in"
      onMouseDown={(e) => {
        pressedBackdrop.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && pressedBackdrop.current) onClose();
        pressedBackdrop.current = false;
      }}
    >
      <div
        ref={panelRef}
        className={["modal-panel scale-in", className].filter(Boolean).join(" ")}
        style={{ maxWidth }}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <div className="modal-header">
          <h2 id={titleId} style={{ fontSize: 17, margin: 0, display: "flex", alignItems: "center", gap: 8, fontFamily: "var(--font-heading)" }}>
            <Icon size={18} />
            {title}
          </h2>
          <button type="button" className="btn-anim" style={{ ...btnGhost, border: "none", padding: 6 }} onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>
  );
}

/**
 * A labelled cell in a `.form-grid`.
 *
 * The transport admin forms used to lean on placeholders alone: "driver name",
 * "latitude (e.g. 22.5726)". A placeholder is not a label — it is gone the
 * moment anything is typed, and in the *edit* case every field arrives
 * pre-filled, so the form opened as a grid of values with nothing saying which
 * was which. Screen readers fare worse still, announcing the hint as the name
 * or not at all.
 *
 * The label wraps the control, so the text is part of the field's hit target and
 * no `htmlFor`/`id` pair has to be kept in sync. Mirrors `Field` on the admin
 * deck, minus the help tooltip these forms have no use for.
 */
export function LabeledField({
  label,
  required,
  full,
  children,
}: {
  label: string;
  required?: boolean;
  full?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 5,
        minWidth: 0,
        gridColumn: full ? "1 / -1" : undefined,
      }}
    >
      <span style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12, color: "var(--color-text-muted)" }}>
        {label}
        {required && (
          <span title="Required" style={{ color: "var(--color-danger-fg)", fontWeight: 700 }}>
            *
          </span>
        )}
      </span>
      {children}
    </label>
  );
}

// Simple client-side pagination for a list that's already loaded in full
// (guests / bookings / vendors tables). Keeps the current page in bounds as
// the underlying list shrinks (e.g. after a delete) or grows.
export function usePagedList<T>(items: T[], pageSize: number) {
  const [page, setPage] = useState(1);
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const safePage = Math.min(page, totalPages);
  useEffect(() => {
    if (page !== safePage) setPage(safePage);
  }, [safePage, page]);
  const pageItems = useMemo(
    () => items.slice((safePage - 1) * pageSize, safePage * pageSize),
    [items, safePage, pageSize]
  );
  return { page: safePage, setPage, totalPages, pageItems, totalItems: items.length };
}

// Prev/next pager shown under a paginated table. Hidden once everything
// already fits on one page.
export function Pager({
  page,
  totalPages,
  totalItems,
  pageSize,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (page: number) => void;
}) {
  if (totalItems === 0 || totalPages <= 1) return null;
  const start = (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, totalItems);
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginTop: 14, flexWrap: "wrap" }}>
      <span style={{ fontSize: 12.5, color: "var(--color-text-muted)" }}>
        {start}–{end} of {totalItems}
      </span>
      <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
        <button
          type="button"
          className="btn-anim"
          style={{ ...btnGhost, padding: "6px 10px" }}
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          aria-label="Previous page"
        >
          <ChevronLeft size={14} />
        </button>
        <span style={{ fontSize: 12.5, color: "var(--color-text-muted)", minWidth: 76, textAlign: "center" }}>
          Page {page} of {totalPages}
        </span>
        <button
          type="button"
          className="btn-anim"
          style={{ ...btnGhost, padding: "6px 10px" }}
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          aria-label="Next page"
        >
          <ChevronRight size={14} />
        </button>
      </div>
    </div>
  );
}

export type MenuItem = {
  label: string;
  icon: React.ComponentType<{ size?: number }>;
  onClick: () => void;
  danger?: boolean;
  active?: boolean;
};

// Small self-contained dropdown (Actions menu, per-row kebab menu). Closes on
// blur (clicking anywhere else) or after an item is chosen.
const MENU_WIDTH = 200; // matches .dropdown-menu min-width
const MENU_GAP = 6; // breathing room between the trigger and the panel
const VIEWPORT_MARGIN = 8; // never let the panel touch the screen edge

/**
 * A row-actions menu that escapes its scroll container.
 *
 * The panel used to be `position: absolute` inside the trigger's wrapper. Every
 * long table in this app is wrapped in `.scroll-x`, which sets
 * `overflow-x: auto` — and CSS computes the *other* axis to `auto` as soon as
 * one axis isn't `visible`, so those containers clip vertically as well as
 * horizontally. The menu on the last row of a table was therefore cut off at
 * the container's bottom edge, and no amount of `z-index` fixes it: clipping by
 * an overflow ancestor happens regardless of stacking order.
 *
 * So the panel renders through a portal on `document.body`, positioned `fixed`
 * from the trigger's own bounding rect. That leaves no overflow ancestor
 * between it and the viewport. It flips above the trigger when there isn't room
 * below — which is the common case for the last row on a phone — and clamps to
 * the viewport on both axes.
 */
export function DropdownMenu({
  trigger,
  items,
  align = "left",
}: {
  trigger: (open: boolean, toggle: () => void) => React.ReactNode;
  items: MenuItem[];
  align?: "left" | "right";
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; maxHeight: number } | null>(null);
  const anchorRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  const place = useCallback(() => {
    const anchor = anchorRef.current;
    if (!anchor) return;
    const r = anchor.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // Measure the panel once it exists; before that, estimate from the item
    // count so the first paint is already in roughly the right place.
    const height = panelRef.current?.offsetHeight || items.length * 33 + 12;
    const width = panelRef.current?.offsetWidth || MENU_WIDTH;

    const below = vh - r.bottom - MENU_GAP - VIEWPORT_MARGIN;
    const above = r.top - MENU_GAP - VIEWPORT_MARGIN;
    // Drop down by default; flip up only when that genuinely helps.
    const flipUp = height > below && above > below;

    const top = flipUp
      ? Math.max(VIEWPORT_MARGIN, r.top - MENU_GAP - Math.min(height, above))
      : r.bottom + MENU_GAP;

    const rawLeft = align === "right" ? r.right - width : r.left;
    const left = Math.min(Math.max(rawLeft, VIEWPORT_MARGIN), vw - width - VIEWPORT_MARGIN);

    setPos({ top, left, maxHeight: Math.max(flipUp ? above : below, 120) });
  }, [align, items.length]);

  // Position before the browser paints, so the panel never appears in the wrong
  // spot and jumps.
  useLayoutEffect(() => {
    if (!open) return;
    place();
  }, [open, place]);

  useEffect(() => {
    if (!open) return;

    // Anything that moves the trigger invalidates the position. Re-placing on
    // scroll is cheaper and less surprising than closing, except that a scroll
    // of the page itself usually means the user has moved on — so re-place for
    // container scrolls (captured) and let the click-away handle the rest.
    const onScrollOrResize = () => place();
    const onPointerDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (anchorRef.current?.contains(t) || panelRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };

    window.addEventListener("scroll", onScrollOrResize, true);
    window.addEventListener("resize", onScrollOrResize);
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("scroll", onScrollOrResize, true);
      window.removeEventListener("resize", onScrollOrResize);
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, place]);

  const panel = (
    <div
      ref={panelRef}
      className="dropdown-menu fade-slide-down"
      role="menu"
      style={{
        position: "fixed",
        top: pos?.top ?? -9999,
        left: pos?.left ?? -9999,
        maxHeight: pos?.maxHeight,
        overflowY: "auto",
        // Hidden until placed, so it never flashes at the top-left corner.
        visibility: pos ? "visible" : "hidden",
      }}
    >
      {items.map((it, i) => {
        const ItemIcon = it.icon;
        return (
          <button
            key={i}
            type="button"
            role="menuitem"
            className="dropdown-item"
            style={{ color: it.danger ? "var(--color-danger-fg)" : "var(--color-text)" }}
            onClick={() => {
              setOpen(false);
              it.onClick();
            }}
          >
            <ItemIcon size={14} />
            {it.label}
            {it.active && <CheckCircle2 size={13} style={{ marginLeft: "auto" }} />}
          </button>
        );
      })}
    </div>
  );

  return (
    <div ref={anchorRef} style={{ display: "inline-block" }}>
      {trigger(open, () =>
        setOpen((o) => {
          if (o) return false;
          setPos(null); // re-measure on every open; rows move as tables re-render
          return true;
        })
      )}
      {/* `document` is absent during the server render, so the portal is
          client-only — the menu is closed on first paint either way. */}
      {open && typeof document !== "undefined" && createPortal(panel, document.body)}
    </div>
  );
}

// Sits in a collapsible's summary: folding a section away shouldn't also hide
// how much is inside it.
export function SectionCount({ n }: { n: number }) {
  return (
    <span
      style={{
        fontSize: 11.5,
        fontWeight: 600,
        color: "var(--color-text-muted)",
        background: "var(--color-surface-alt)",
        border: "1px solid var(--color-border)",
        borderRadius: 999,
        padding: "1px 9px",
        flexShrink: 0,
      }}
    >
      {n}
    </span>
  );
}

// The heading over a row of tiles: what this row counts, the one caveat that
// stops the numbers being read wrong, and whatever switches how they're
// counted.
//
// The caveat is a sentence or two of prose, which is worth its room on a
// desktop and costs a third of a phone screen — three bands of it on the
// Guests tab pushed the first number below the fold. So on a phone the note
// folds behind the (i) beside the title: the same words, one tap away, and
// the numbers start at the top of the screen where they belong. The button
// only exists on a phone — see .stat-band-info in globals.css.
export function StatBand({
  icon: Icon,
  title,
  note,
  action,
}: {
  icon?: React.ComponentType<{ size?: number }>;
  title: string;
  note: string;
  action?: React.ReactNode;
}) {
  const [noteOpen, setNoteOpen] = useState(false);
  const noteId = useId();
  return (
    <div className="stat-band">
      <span className="stat-band-title">
        {Icon && <Icon size={13} />}
        {title}
      </span>
      <button
        type="button"
        className="stat-band-info"
        aria-expanded={noteOpen}
        aria-controls={noteId}
        aria-label={noteOpen ? `Hide what ${title} counts` : `What ${title} counts`}
        onClick={() => setNoteOpen((o) => !o)}
      >
        <Info size={13} />
      </button>
      <span id={noteId} className={"stat-band-note" + (noteOpen ? " open" : "")}>
        {note}
      </span>
      {action}
    </div>
  );
}

// Each tone is a colour and the wash it sits on: the number takes the colour,
// the tile's icon takes both. Tone is the quickest read on a phone, where two
// tiles fit across and the labels are down to 11px — green is settled, amber
// wants chasing, grey is nobody's problem yet.
const TILE_TONES: Record<string, { fg: string; bg: string }> = {
  brand: { fg: "var(--color-primary)", bg: "var(--color-accent-light)" },
  muted: { fg: "var(--color-text-muted)", bg: "var(--color-surface-alt)" },
  success: { fg: "var(--color-success-fg)", bg: "var(--color-success-bg)" },
  warning: { fg: "var(--color-warning-fg)", bg: "var(--color-warning-bg)" },
  danger: { fg: "var(--color-danger-fg)", bg: "var(--color-danger-bg)" },
  info: { fg: "var(--color-info-fg)", bg: "var(--color-info-bg)" },
};

// A number with its label. `sub` is the second reading of the same figure —
// people against rows, say — and a tile with an `onClick` becomes the way
// into the list it is counting, so the number is never a dead end.
//
// `icon` is what the tile is, in one glyph, on the tone's own wash. It carries
// most of the meaning where the label can't: two tiles across a phone leave
// room for "Stay not answered" and little else, and a wall of numbers in the
// same colour tells you nothing about which of them needs you. It is
// decoration to a screen reader — the label says the same thing in words.
export function Tile({
  label,
  value,
  sub,
  tone = "brand",
  icon: Icon,
  title,
  onClick,
  active,
}: {
  label: string;
  value: number | string;
  sub?: string;
  tone?: keyof typeof TILE_TONES;
  icon?: React.ComponentType<{ size?: number }>;
  title?: string;
  onClick?: () => void;
  active?: boolean;
}) {
  const t = TILE_TONES[tone] || TILE_TONES.brand;
  // What it counts on top, beside its glyph, and the number under it, large:
  // the order a dashboard card is read in. The number keeps the tone's colour.
  const body = (
    <>
      <div className="stat-tile-head">
        {Icon && (
          <span className="stat-tile-icon" style={{ background: t.bg, color: t.fg }} aria-hidden="true">
            <Icon size={14} />
          </span>
        )}
        <span className="stat-tile-label">{label}</span>
      </div>
      <div className="stat-tile-value" style={{ color: t.fg }}>
        {value}
      </div>
      {sub && <div className="stat-tile-sub">{sub}</div>}
    </>
  );
  if (!onClick) {
    return (
      <div className="fade-in stat-tile" style={card} title={title}>
        {body}
      </div>
    );
  }
  return (
    <button
      type="button"
      className="fade-in btn-anim stat-tile"
      title={title}
      aria-pressed={!!active}
      onClick={onClick}
      style={{
        ...card,
        cursor: "pointer",
        textAlign: "left",
        font: "inherit",
        color: "inherit",
        // Picked: a ring in the accent rather than a fill, so the number's own
        // colour still reads.
        borderColor: active ? "var(--color-primary)" : "var(--color-border)",
        boxShadow: active ? "0 0 0 1px var(--color-primary)" : card.boxShadow,
        background: active ? "var(--color-accent-light)" : "var(--color-surface)",
      }}
    >
      {body}
    </button>
  );
}

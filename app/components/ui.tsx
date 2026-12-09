"use client";

import React, { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, ChevronLeft, ChevronRight, Columns3, Eye, Info, RotateCcw, Search, X } from "lucide-react";
import { btnGhost, card, input, td, th } from "../../lib/ui";
import { visibleColumns, type ColumnSpec } from "../../lib/useColumnWidths";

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
          className="search-clear-btn"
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
// Dialogs open on top of one another (a file preview over a vendor's files):
// only the top one answers Escape and keeps Tab inside itself.
const modalStack: object[] = [];

// ---- Back closes a dialog ----------------------------------------------------
// On Android the system Back gesture is how a sheet is dismissed; here it used
// to change the tab underneath instead. So an open dialog owns a history entry
// (same URL, `{ wcdModal: id }` in its state), and Back popping that entry
// closes it. A dialog closed any other way (×, Escape, Save) steps back over
// its own entry, so Back never lands on a dead one.
//
// The step back is asynchronous, and a dialog often opens another as it closes
// (the guest sheet's Edit). A push made in that gap would be the entry the
// pending Back pops, closing the new dialog at once. So while our own Backs
// are in flight, pushes wait for them, and the popstate events they cause are
// marked as ours for every dialog to ignore.
let pendingBacks = 0;
const queuedPushes: (() => void)[] = [];
const ownPops = new WeakSet<Event>();
let popWatcherInstalled = false;
function watchOwnPops() {
  if (popWatcherInstalled || typeof window === "undefined") return;
  popWatcherInstalled = true;
  window.addEventListener("popstate", (e) => {
    if (pendingBacks === 0) return;
    pendingBacks--;
    ownPops.add(e);
    if (pendingBacks === 0) queuedPushes.splice(0).forEach((push) => push());
  });
}

export function Modal({
  open,
  onClose,
  title,
  icon: Icon,
  children,
  footer,
  maxWidth = 640,
  className,
  side,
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
  /** Slide in from the right edge, full height, instead of centring. Still a
   *  bottom sheet on a phone. For reading beside the page (the About panel)
   *  rather than filling in a form over it. */
  side?: boolean;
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
  const me = useRef<object>({});
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    watchOwnPops();
    const id = Math.random().toString(36).slice(2);
    let hasEntry = false;
    let closedByBack = false;
    const push = () => {
      window.history.pushState({ ...(window.history.state || {}), wcdModal: id }, "");
      hasEntry = true;
    };
    if (pendingBacks > 0) queuedPushes.push(push);
    else push();
    const onPop = (e: PopStateEvent) => {
      if (ownPops.has(e) || !hasEntry) return;
      if (window.history.state?.wcdModal === id) return;
      // Only the dialog on top answers; one underneath keeps its own entry.
      if (modalStack[modalStack.length - 1] !== me.current) return;
      closedByBack = true;
      onCloseRef.current();
    };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      const queued = queuedPushes.indexOf(push);
      if (queued >= 0) queuedPushes.splice(queued, 1);
      // Closed some other way, and our entry is still the current one: step
      // back over it. (If something else has replaced it — a tab picked from
      // the More sheet — there is nothing of ours left to remove.)
      if (hasEntry && !closedByBack && window.history.state?.wcdModal === id) {
        pendingBacks++;
        window.history.back();
      }
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const self = me.current;
    modalStack.push(self);
    return () => {
      const i = modalStack.lastIndexOf(self);
      if (i >= 0) modalStack.splice(i, 1);
    };
  }, [open]);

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
      if (modalStack[modalStack.length - 1] !== me.current) return;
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
      className={"modal-overlay fade-in" + (side ? " modal-overlay--side" : "")}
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
        className={["modal-panel", side ? "modal-panel--side" : "scale-in", className].filter(Boolean).join(" ")}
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
 * Everything about one row of a table, and what can be done to it, as a sheet.
 * Opened by tapping the row's name. On a phone the table is a sideways swipe
 * and a cell's tooltip never shows, so this is how the rest of the row is
 * reached; on a laptop it is a readable summary. `actions` are the same items
 * as the row's ⋮ menu, as large buttons; picking one closes the sheet first.
 * Styled with the guest sheet's classes (.guest-sheet*).
 */
export function RecordSheet({
  open,
  onClose,
  title,
  icon,
  rows,
  actions,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  icon: React.ComponentType<{ size?: number }>;
  rows: { label: string; value: React.ReactNode }[];
  actions: MenuItem[];
}) {
  return (
    <Modal open={open} onClose={onClose} title={title} icon={icon} maxWidth={520}>
      <dl className="guest-sheet">
        {rows.map((r) => (
          <div key={r.label} className="guest-sheet-row">
            <dt>{r.label}</dt>
            <dd>{r.value}</dd>
          </div>
        ))}
      </dl>
      {actions.length > 0 && (
        <div className="guest-sheet-actions">
          {actions.map((it) => {
            const Icon = it.icon;
            return (
              <button
                key={it.label}
                type="button"
                className={"guest-sheet-action btn-anim" + (it.danger ? " is-danger" : "")}
                onClick={() => {
                  onClose();
                  it.onClick();
                }}
              >
                <Icon size={16} aria-hidden="true" />
                {it.label}
              </button>
            );
          })}
        </div>
      )}
    </Modal>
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
  /** Keep the menu open after this item is picked — a checkbox list. */
  keepOpen?: boolean;
  /** Renders a checkbox instead of a check mark, for an on/off choice. */
  checkbox?: boolean;
  /** Draws a divider above this item. */
  separator?: boolean;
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
  // Keyboard use. The panel is portalled to the end of <body>, so Tab from the
  // trigger never reached it: the menu could be opened from the keyboard but
  // not used. Now opening moves focus to the first item, the arrow keys, Home
  // and End move between items, and Escape, Tab or picking an item closes it
  // and puts focus back on the trigger.
  const returnFocusTo = useRef<HTMLElement | null>(null);
  const focusedOnOpen = useRef(false);
  const close = useCallback((restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) returnFocusTo.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (!open) {
      focusedOnOpen.current = false;
      return;
    }
    if (!pos || focusedOnOpen.current) return;
    focusedOnOpen.current = true;
    panelRef.current?.querySelector<HTMLElement>('[role^="menuitem"]')?.focus({ preventScroll: true });
  }, [open, pos]);
  const onPanelKey = (e: React.KeyboardEvent) => {
    const list = Array.from(panelRef.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? []);
    if (list.length === 0) return;
    const i = list.indexOf(document.activeElement as HTMLElement);
    const go = (n: number) => {
      e.preventDefault();
      list[(n + list.length) % list.length]?.focus();
    };
    if (e.key === "ArrowDown") go(i + 1);
    else if (e.key === "ArrowUp") go(i < 0 ? list.length - 1 : i - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(list.length - 1);
    else if (e.key === "Tab") {
      e.preventDefault();
      close(true);
    }
  };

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
      if (e.key === "Escape") close(true);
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
  }, [open, place, close]);

  const panel = (
    <div
      ref={panelRef}
      className="dropdown-menu fade-slide-down"
      role="menu"
      onKeyDown={onPanelKey}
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
            role={it.checkbox ? "menuitemcheckbox" : "menuitem"}
            aria-checked={it.checkbox ? !!it.active : undefined}
            className="dropdown-item"
            style={{
              color: it.danger ? "var(--color-danger-fg)" : "var(--color-text)",
              // A destructive item is always set apart from the one above it,
              // so a slip of the thumb doesn't land on Delete.
              borderTop:
                it.separator || (it.danger && i > 0 && !items[i - 1].danger)
                  ? "1px solid var(--color-border)"
                  : undefined,
            }}
            onClick={() => {
              if (!it.keepOpen) close(true);
              it.onClick();
            }}
          >
            {it.checkbox ? (
              <input
                type="checkbox"
                className="checkbox-input"
                checked={!!it.active}
                readOnly
                tabIndex={-1}
                aria-hidden="true"
                style={{ margin: 0, pointerEvents: "none" }}
              />
            ) : (
              <ItemIcon size={14} />
            )}
            {it.label}
            {it.active && !it.checkbox && <CheckCircle2 size={13} style={{ marginLeft: "auto" }} />}
          </button>
        );
      })}
    </div>
  );

  return (
    <div ref={anchorRef} style={{ display: "inline-block" }}>
      {trigger(open, () => {
        if (!open) returnFocusTo.current = document.activeElement as HTMLElement | null;
        setOpen((o) => {
          if (o) return false;
          setPos(null); // re-measure on every open; rows move as tables re-render
          return true;
        });
      })}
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

// Several related numbers in one card: a header saying what they count, then
// the numbers side by side, split by hairlines.
//
// This replaced a StatBand over a row of separate tiles. The Guests tab
// stacked three of those, 16 tiles of about 150px each, and the guest list
// started below the fold on a laptop. One card per group says the same with
// half the height, and the explanation that used to sit beside the title
// folds behind the (i). It is in the page's About panel too.
//
// The tiles inside are the ordinary `Tile`s. Inside a group they draw as
// segments (see TileGroupContext below), so a call site wraps its tiles and
// changes nothing else, and a segment with `onClick` is still a filter.
//
// The column count follows the card's own width, through a container query,
// not the screen. A group in the two-up grid on a wide screen and a group
// full width on a tablet wrap at the same card width. `--kpi-n*` carries the
// counts in, because CSS cannot count a grid's children.
const TileGroupContext = createContext(false);

export function KpiGroup({
  icon: Icon,
  title,
  note,
  action,
  footer,
  children,
}: {
  icon?: React.ComponentType<{ size?: number }>;
  title: string;
  note?: string;
  action?: React.ReactNode;
  /** A line under the numbers, such as the per-head cost on Overview's Money. */
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  const [noteOpen, setNoteOpen] = useState(false);
  const noteId = useId();
  const n = Math.max(1, React.Children.toArray(children).filter(Boolean).length);
  // Wide: every segment on one row. Medium: rows of three, but four stays
  // four, because 2+2 reads better than 3+1. Narrow: rows of two, except
  // three across for groups of three, five and six, whose labels still fit.
  const md = n >= 5 ? 3 : n;
  const sm = n === 4 ? 2 : Math.min(n, 3);
  return (
    <section
      className="kpi-group fade-in"
      style={{ "--kpi-n": n, "--kpi-n-md": md, "--kpi-n-sm": sm } as React.CSSProperties}
      aria-label={title}
    >
      <div className="kpi-group-head">
        <h3 className="kpi-group-title">
          {Icon && <Icon size={13} />}
          {title}
        </h3>
        {note && (
          <button
            type="button"
            className="kpi-group-info"
            aria-expanded={noteOpen}
            aria-controls={noteId}
            aria-label={noteOpen ? `Hide what ${title} counts` : `What ${title} counts`}
            onClick={() => setNoteOpen((o) => !o)}
          >
            <Info size={13} />
          </button>
        )}
        {action && <div className="kpi-group-action">{action}</div>}
        {note && (
          <p id={noteId} className={"kpi-group-note" + (noteOpen ? " open" : "")}>
            {note}
          </p>
        )}
      </div>
      <div className="kpi-group-row">
        <TileGroupContext.Provider value={true}>{children}</TileGroupContext.Provider>
      </div>
      {footer && <div className="kpi-group-footer">{footer}</div>}
    </section>
  );
}

/** Lays out several KpiGroups: one per row, two per row once each has room for
 *  all its numbers on one line. */
export function KpiGroups({ children }: { children: React.ReactNode }) {
  return <div className="kpi-groups">{children}</div>;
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
  const inGroup = useContext(TileGroupContext);
  if (inGroup) {
    // A segment of a KpiGroup: the label beside its glyph, then the number
    // with its second reading on the same line, so a segment is two lines tall.
    const seg = (
      <>
        <span className="kpi-seg-head">
          {Icon && (
            <span className="kpi-seg-icon" style={{ background: t.bg, color: t.fg }} aria-hidden="true">
              <Icon size={12} />
            </span>
          )}
          <span className="kpi-seg-label">{label}</span>
        </span>
        <span className="kpi-seg-figure">
          <span className="kpi-seg-value" style={{ color: t.fg }}>
            {value}
          </span>
          {sub && <span className="kpi-seg-sub">{sub}</span>}
        </span>
      </>
    );
    if (!onClick) {
      return (
        <div className="kpi-seg" title={title}>
          {seg}
        </div>
      );
    }
    return (
      <button
        type="button"
        className={"kpi-seg kpi-seg--button" + (active ? " is-active" : "")}
        title={title}
        aria-pressed={!!active}
        onClick={onClick}
      >
        {seg}
      </button>
    );
  }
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

// A header cell whose right edge can be dragged to change the column's width.
// The widths themselves live in `useColumnWidths` (lib/useColumnWidths.ts);
// this is only the handle. The handle is a focusable separator, so a keyboard
// can resize too: Left and Right nudge it, Home resets it. A double-click
// resets it as well.
export function ResizableTh({
  label,
  colKey,
  width,
  onResizeStart,
  onNudge,
  onReset,
  style,
  children,
}: {
  label: string;
  colKey: string;
  width: number;
  onResizeStart: (colKey: string, e: React.PointerEvent) => void;
  onNudge: (colKey: string, delta: number) => void;
  onReset: (colKey: string) => void;
  style?: React.CSSProperties;
  /** What the header shows, when it is more than the label. */
  children?: React.ReactNode;
}) {
  return (
    <th style={style} className="resizable-th" title={label}>
      <span className="th-label">{children ?? label}</span>
      <span
        role="separator"
        aria-orientation="vertical"
        aria-label={`Resize ${label} column`}
        aria-valuenow={Math.round(width)}
        tabIndex={0}
        className="col-resizer"
        onPointerDown={(e) => onResizeStart(colKey, e)}
        onDoubleClick={() => onReset(colKey)}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") {
            e.preventDefault();
            onNudge(colKey, -16);
          } else if (e.key === "ArrowRight") {
            e.preventDefault();
            onNudge(colKey, 16);
          } else if (e.key === "Home") {
            e.preventDefault();
            onReset(colKey);
          }
        }}
      />
    </th>
  );
}

type ColumnWidthsApi = {
  widths: Record<string, number>;
  startResize: (colKey: string, e: React.PointerEvent) => void;
  nudge: (colKey: string, delta: number) => void;
  resetOne: (colKey: string) => void;
};

/** The <colgroup> that gives each column of a `.data-table` its width. */
export function ColGroup({ columns, widths }: { columns: ColumnSpec[]; widths: Record<string, number> }) {
  return (
    <colgroup>
      {columns.map((c) => (
        <col key={c.key} style={{ width: widths[c.key] }} />
      ))}
    </colgroup>
  );
}

/**
 * The header row of a `.data-table`. A column marked `resizable: false` gets a
 * plain header holding `special[key]` (the select-all checkbox, say). Every
 * other column gets its label and a drag handle. `pinned` maps a column to
 * its left offset for the columns that stay put while the rest scroll sideways.
 */
export function ResizableHeadRow({
  columns,
  cols,
  special,
  pinned,
  heads,
}: {
  columns: ColumnSpec[];
  cols: ColumnWidthsApi;
  special?: Partial<Record<string, React.ReactNode>>;
  pinned?: Partial<Record<string, number>>;
  /** What a resizable header shows when it is more than its label. */
  heads?: Partial<Record<string, React.ReactNode>>;
}) {
  return (
    <tr style={{ textAlign: "left" }}>
      {columns.map((c) => {
        const left = pinned?.[c.key];
        const pin: React.CSSProperties | null = left === undefined ? null : { position: "sticky", left, zIndex: 4 };
        if (c.resizable === false) {
          return (
            <th key={c.key} style={{ ...th, ...pin }}>
              {special?.[c.key] ?? <span className="sr-only">{c.label}</span>}
            </th>
          );
        }
        return (
          <ResizableTh
            key={c.key}
            label={c.label}
            colKey={c.key}
            width={cols.widths[c.key]}
            onResizeStart={cols.startResize}
            onNudge={cols.nudge}
            onReset={cols.resetOne}
            style={{ ...th, ...pin }}
          >
            {heads?.[c.key]}
          </ResizableTh>
        );
      })}
    </tr>
  );
}

/** Pins a body cell to the left edge of its table box while the rest scroll
 *  sideways. Give it `className="sticky-col"` too, for its own fill. */
export function stickyColStyle(left: number): React.CSSProperties {
  return { position: "sticky", left, zIndex: 1 };
}

/**
 * Every list table in the deck: a box with a height of its own that scrolls
 * both ways, a header that stays put, columns from one `ColumnSpec[]` that can
 * be dragged wider or narrower (`useColumnWidths`), and rows of one or two
 * clipped lines. See "Tables with a fixed box" in the README.
 *
 * The rows are the caller's: a body cell in a pinned column takes
 * `className="sticky-col"` and `stickyColStyle(left)`, and a full-width row
 * takes `colSpan={columns.length}`.
 */
export function DataTable({
  label,
  columns,
  cols,
  special,
  pinned,
  heads,
  children,
}: {
  /** Names the scroll region for a screen reader. */
  label: string;
  columns: ColumnSpec[];
  cols: ColumnWidthsApi & { total: number; hidden?: ReadonlySet<string> };
  special?: Partial<Record<string, React.ReactNode>>;
  pinned?: Partial<Record<string, number>>;
  heads?: Partial<Record<string, React.ReactNode>>;
  children: React.ReactNode;
}) {
  // Hidden columns are dropped here; the caller skips their body cells with
  // `cols.show(key)` and sizes full-width rows with `cols.visibleCount`.
  const shown = useMemo(() => (cols.hidden ? visibleColumns(columns, cols.hidden) : columns), [columns, cols.hidden]);
  // A narrow ⋮ column at the end is pinned to the right edge, like the name on
  // the left, so a row's actions are in reach without swiping across the whole
  // table — on a phone the Guests table is ~1,800px wide. Wide action columns
  // (buttons rather than a menu) stay in the flow: pinned beside the name they
  // would leave no room on a phone for anything else.
  const last = shown[shown.length - 1];
  const pinActions = last?.key === "actions" && (cols.widths[last.key] ?? last.width) <= 64;
  return (
    <div className="table-box" tabIndex={0} role="region" aria-label={label}>
      <table className={"data-table" + (pinActions ? " has-pinned-actions" : "")} style={{ width: cols.total, minWidth: "100%" }}>
        <ColGroup columns={shown} widths={cols.widths} />
        <thead>
          <ResizableHeadRow columns={shown} cols={cols} special={special} pinned={pinned} heads={heads} />
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

type ColumnsMenuApi = {
  choosable: ColumnSpec[];
  hidden: ReadonlySet<string>;
  hiddenCount: number;
  toggle: (key: string) => void;
  showAll: () => void;
  reset: () => void;
};

/** The items of a table's Columns menu: one checkbox per column the person
 *  may hide, then "show all" and "reset widths". Exported so an Actions
 *  menu can carry them too. */
export function columnMenuItems(cols: ColumnsMenuApi): MenuItem[] {
  return [
    ...cols.choosable.map<MenuItem>((c) => ({
      label: c.label,
      icon: Columns3,
      checkbox: true,
      keepOpen: true,
      active: !cols.hidden.has(c.key),
      onClick: () => cols.toggle(c.key),
    })),
    ...(cols.hiddenCount > 0
      ? [{ label: "Show all columns", icon: Eye, keepOpen: true, separator: true, onClick: cols.showAll }]
      : []),
    { label: "Reset column widths", icon: RotateCcw, separator: cols.hiddenCount === 0, onClick: cols.reset },
  ];
}

/**
 * Choose which columns a table shows, and put widths back. The choice is
 * this person's, kept in this browser (`useColumnWidths`); a column the deck
 * forces off — money, for a coordinator — isn't offered. The trigger says how
 * many are hidden, so a missing column is never a mystery.
 */
export function ColumnsMenu({ cols }: { cols: ColumnsMenuApi }) {
  return (
    <DropdownMenu
      align="right"
      items={columnMenuItems(cols)}
      trigger={(_open, toggle) => (
        <button
          type="button"
          className="btn-anim"
          style={{ ...btnGhost, padding: "6px 9px" }}
          onClick={toggle}
          aria-label={cols.hiddenCount > 0 ? `Columns, ${cols.hiddenCount} hidden` : "Columns"}
          title="Choose columns"
        >
          <Columns3 size={14} aria-hidden="true" />
          {cols.hiddenCount > 0 && <span style={{ fontSize: 12 }}>{cols.hiddenCount} hidden</span>}
        </button>
      )}
    />
  );
}

/** Puts a table's columns back to their default widths. For a table whose
 *  toolbar has no Actions menu to hold the same command. */
export function ResetColumnsButton({ onReset }: { onReset: () => void }) {
  return (
    <button
      type="button"
      className="btn-anim"
      style={{ ...btnGhost, padding: "6px 9px" }}
      onClick={onReset}
      aria-label="Reset column widths"
      title="Reset column widths"
    >
      <Columns3 size={14} aria-hidden="true" />
    </button>
  );
}

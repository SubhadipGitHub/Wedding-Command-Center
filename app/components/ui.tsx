"use client";

import React, { useEffect, useMemo, useState } from "react";
import { CheckCircle2, ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import { btnGhost, input, td } from "../../lib/ui";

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
  return (
    <div style={{ marginBottom: 4, flex: "1 1 260px", minWidth: 0 }}>
      <h2 style={{ fontSize: 17, margin: 0, display: "flex", alignItems: "center", gap: 8, fontFamily: "var(--font-heading)" }}>
        <Icon size={18} style={{ flexShrink: 0 }} />
        {title}
      </h2>
      {help && <p style={{ fontSize: 12.5, color: "var(--color-text-muted)", margin: "4px 0 0", lineHeight: 1.55 }}>{help}</p>}
    </div>
  );
}

// Centered on desktop, bottom-sheet on mobile (see .modal-overlay/.modal-panel
// in globals.css). Esc closes; clicking the backdrop closes; clicking inside
// the panel does not.
export function Modal({
  open,
  onClose,
  title,
  icon: Icon,
  children,
  footer,
  maxWidth = 640,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  icon: React.ComponentType<{ size?: number }>;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidth?: number;
}) {
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="modal-overlay fade-in" onMouseDown={onClose}>
      <div className="modal-panel scale-in" style={{ maxWidth }} onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 style={{ fontSize: 17, margin: 0, display: "flex", alignItems: "center", gap: 8, fontFamily: "var(--font-heading)" }}>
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
  return (
    <div
      style={{ position: "relative", display: "inline-block" }}
      tabIndex={-1}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false);
      }}
    >
      {trigger(open, () => setOpen((o) => !o))}
      {open && (
        <div
          className="dropdown-menu fade-slide-down"
          style={{ [align === "right" ? "right" : "left"]: 0 }}
        >
          {items.map((it, i) => {
            const ItemIcon = it.icon;
            return (
              <button
                key={i}
                type="button"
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
      )}
    </div>
  );
}

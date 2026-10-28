"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { CornerDownLeft, Search } from "lucide-react";
import { Modal } from "./ui";
import { input } from "../../lib/ui";

export type PaletteItem = {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon: React.ComponentType<{ size?: number }>;
  run: () => void;
};

// Past this many matches per group the list stops being something you scan
// and becomes something you scroll; a longer name narrows it faster.
const PER_GROUP = 6;

// "Jump to…" for the deck: every tab, every guest and every vendor behind one
// box, opened from the top bar or with ⌘K / Ctrl+K. It moves you; it never
// changes anything, so it needs no permission check of its own.
//
// Built on `Modal` for the focus trap, Escape and the bottom-sheet layout on a
// phone. The list is a listbox driven from the input with
// `aria-activedescendant`, so focus stays in the box while the arrow keys move
// the highlight — the pattern screen readers expect from a combobox.
export default function CommandPalette({
  open,
  onClose,
  items,
}: {
  open: boolean;
  onClose: () => void;
  items: PaletteItem[];
}) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();

  // Fresh every time it opens: a palette that reopens on last time's half-typed
  // name is a palette you have to clear before you can use it.
  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActive(0);
    // After Modal's own effect, which puts focus on the panel.
    const id = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [open]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    const counts: Record<string, number> = {};
    const out: PaletteItem[] = [];
    for (const it of items) {
      // With nothing typed, only the tabs: a list of every guest is not a menu.
      if (!q && it.group !== "Go to") continue;
      if (q && !`${it.label} ${it.hint || ""}`.toLowerCase().includes(q)) continue;
      counts[it.group] = (counts[it.group] || 0) + 1;
      if (counts[it.group] > PER_GROUP) continue;
      out.push(it);
    }
    return out;
  }, [items, query]);

  useEffect(() => {
    setActive(0);
  }, [query]);

  function pick(it: PaletteItem | undefined) {
    if (!it) return;
    onClose();
    it.run();
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => (matches.length ? (a + 1) % matches.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => (matches.length ? (a - 1 + matches.length) % matches.length : 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      pick(matches[active]);
    }
  }

  // Keep the highlighted row in view as the arrow keys walk past the fold.
  useEffect(() => {
    if (!open) return;
    document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active, open, listId]);

  let lastGroup = "";
  return (
    <Modal open={open} onClose={onClose} title="Jump to" icon={Search} maxWidth={560}>
      <div className="palette">
        <div className="palette-input">
          <Search size={15} aria-hidden="true" />
          <input
            ref={inputRef}
            style={{ ...input, width: "100%", paddingLeft: 34 }}
            placeholder="A tab, a guest or a vendor"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={matches[active] ? `${listId}-${active}` : undefined}
            aria-label="Jump to a tab, a guest or a vendor"
            autoComplete="off"
            spellCheck={false}
          />
        </div>
        <div id={listId} role="listbox" aria-label="Results" className="palette-list">
          {matches.length === 0 && (
            <div className="palette-empty" role="status">
              Nothing called “{query.trim()}”. Try part of a name.
            </div>
          )}
          {matches.map((it, i) => {
            const Icon = it.icon;
            const heading = it.group !== lastGroup ? it.group : null;
            lastGroup = it.group;
            return (
              <React.Fragment key={it.id}>
                {heading && (
                  <div className="palette-group" aria-hidden="true">
                    {heading}
                  </div>
                )}
                <div
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  className="palette-option"
                  onMouseMove={() => setActive(i)}
                  onClick={() => pick(it)}
                >
                  <span className="palette-option-icon" aria-hidden="true">
                    <Icon size={15} />
                  </span>
                  <span className="palette-option-text">
                    <span className="palette-option-label">{it.label}</span>
                    {it.hint && <span className="palette-option-hint">{it.hint}</span>}
                  </span>
                  {i === active && <CornerDownLeft size={13} aria-hidden="true" className="palette-option-enter" />}
                </div>
              </React.Fragment>
            );
          })}
        </div>
      </div>
    </Modal>
  );
}

"use client";

// The building blocks every add/edit dialog in the deck is made from. Moved
// out of app/page.tsx when the dialogs started moving into their own files.

import React, { useLayoutEffect, useRef, useState } from "react";
import { HelpCircle } from "lucide-react";

// ---- modal form building blocks ----
// Every add/edit dialog is built from these three, so the same rules read the
// same way everywhere: fields grouped into titled sections, each section
// labelled Required or Optional, a red asterisk on any field the form won't
// save without, and a ? icon carrying the explanation that used to be buried
// in placeholder text.
// Hover or focus to read it, tap to pin it open — a native `title` tooltip is
// too slow to appear and never shows on touch.
export function FieldHelp({ text }: { text: string }) {
  const [shown, setShown] = useState(false);
  // Kept on screen: a ? near the right edge (the second column of a form, or
  // any field on a phone) used to open its 230px note off the edge.
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const [place, setPlace] = useState<{ left: number; width: number }>({ left: -8, width: 230 });
  useLayoutEffect(() => {
    if (!shown || !btnRef.current) return;
    const r = btnRef.current.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const width = Math.min(230, vw - 16);
    const left = Math.max(8 - r.left, Math.min(-8, vw - 8 - width - r.left));
    setPlace({ left, width });
  }, [shown]);
  return (
    <span style={{ position: "relative", display: "inline-flex", flexShrink: 0 }}>
      <button
        ref={btnRef}
        type="button"
        className="field-help-btn"
        aria-label={text}
        onMouseEnter={() => setShown(true)}
        onMouseLeave={() => setShown(false)}
        onFocus={() => setShown(true)}
        onBlur={() => setShown(false)}
        onClick={(e) => {
          e.preventDefault();
          setShown((v) => !v);
        }}
        style={{
          display: "inline-flex",
          alignItems: "center",
          padding: 0,
          border: "none",
          background: "none",
          color: shown ? "var(--color-primary)" : "var(--color-text-faint)",
          cursor: "help",
        }}
      >
        <HelpCircle size={13} />
      </button>
      {shown && (
        <span
          role="tooltip"
          style={{
            position: "absolute",
            top: "calc(100% + 6px)",
            left: place.left,
            zIndex: 10,
            width: place.width,
            padding: "8px 10px",
            borderRadius: "var(--radius-sm)",
            background: "var(--color-text)",
            color: "var(--color-bg)",
            fontSize: 12,
            lineHeight: 1.45,
            fontWeight: 400,
            textTransform: "none",
            letterSpacing: 0,
            boxShadow: "var(--shadow-md)",
            pointerEvents: "none",
          }}
        >
          {text}
        </span>
      )}
    </span>
  );
}

export function FormSection({
  title,
  help,
  required,
  children,
}: {
  title: string;
  help?: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section style={{ marginBottom: 18 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
        <h3
          style={{
            margin: 0,
            fontSize: 12,
            fontWeight: 700,
            letterSpacing: 0.5,
            textTransform: "uppercase",
            color: "var(--color-text-muted)",
          }}
        >
          {title}
        </h3>
        <span
          style={{
            padding: "1px 7px",
            borderRadius: 10,
            fontSize: 10.5,
            fontWeight: 600,
            letterSpacing: 0.3,
            textTransform: "uppercase",
            background: required ? "var(--color-danger-bg)" : "var(--color-surface-alt)",
            color: required ? "var(--color-danger-fg)" : "var(--color-text-faint)",
            border: required ? "none" : "1px solid var(--color-border)",
          }}
        >
          {required ? "Required" : "Optional"}
        </span>
        {help && <FieldHelp text={help} />}
      </div>
      <div style={{ height: 1, background: "var(--color-border)", margin: "7px 0 12px" }} />
      <div className="form-grid" style={{ alignItems: "start" }}>
        {children}
      </div>
    </section>
  );
}

// `group` renders a <div> instead of a <label> — for composite controls (a row
// of checkboxes, a picker) where wrapping everything in one label would make
// clicking the caption focus an arbitrary child.
export function Field({
  label,
  help,
  required,
  full,
  group,
  children,
}: {
  label: string;
  help?: string;
  required?: boolean;
  full?: boolean;
  group?: boolean;
  children: React.ReactNode;
}) {
  const Tag: any = group ? "div" : "label";
  return (
    <Tag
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
        {help && <FieldHelp text={help} />}
      </span>
      {children}
    </Tag>
  );
}

// Sits at the top of every add/edit dialog so the asterisk needs no guessing.
export function FormLegend({ text }: { text?: string }) {
  return (
    <p style={{ fontSize: 12, color: "var(--color-text-muted)", margin: "0 0 16px" }}>
      <span style={{ color: "var(--color-danger-fg)", fontWeight: 700 }}>*</span> marks a required field
      {text ? ` — ${text}` : ". Tap or hover any ? for more on what a field does."}
    </p>
  );
}

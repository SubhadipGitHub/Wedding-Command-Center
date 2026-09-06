"use client";

import React, { useEffect, useRef } from "react";
import { ChevronDown } from "lucide-react";

// A foldable block, built on <details>/<summary> so keyboard and screen-reader
// behaviour come for free.
//
// The default differs by screen: open on a desktop, where there is room and
// folding things away only hides them, and closed on a phone, where these
// pages otherwise become a very long scroll. That can't be expressed in CSS
// alone, so it's decided once on mount and then left alone — reopening it on
// resize would fight whatever the reader had just chosen.

export default function CollapsibleSection({
  title,
  icon: Icon,
  subtitle,
  badge,
  children,
  defaultOpen,
  collapseBelow = 860,
}: {
  title: string;
  icon?: React.ComponentType<{ size?: number }>;
  subtitle?: string;
  /** A count or status shown next to the title while collapsed. */
  badge?: React.ReactNode;
  children: React.ReactNode;
  /** Overrides the by-screen default entirely. */
  defaultOpen?: boolean;
  collapseBelow?: number;
}) {
  const ref = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    if (!ref.current) return;
    if (defaultOpen !== undefined) {
      ref.current.open = defaultOpen;
    } else {
      // No matchMedia during SSR, and older Safari lacks it on some paths.
      const narrow = typeof window.matchMedia === "function" && window.matchMedia(`(max-width: ${collapseBelow}px)`).matches;
      ref.current.open = !narrow;
    }
    // Deliberately once: after this the reader owns the open state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <details
      ref={ref}
      className="collapsible"
      // Open for the server render so the content is in the HTML for search,
      // for no-JS, and for anyone whose JS hasn't hydrated yet. The effect
      // above folds it on a narrow screen a moment later.
      open
    >
      <summary>
        {Icon && <Icon size={17} />}
        <span style={{ minWidth: 0 }}>
          <span style={{ display: "block" }}>{title}</span>
          {subtitle && (
            <span style={{ display: "block", fontWeight: 400, fontSize: 12.5, color: "var(--color-text-muted)", marginTop: 2 }}>
              {subtitle}
            </span>
          )}
        </span>
        {badge}
        <ChevronDown size={16} className="chevron" />
      </summary>
      <div className="collapsible-body">{children}</div>
    </details>
  );
}

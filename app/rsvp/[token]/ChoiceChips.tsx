"use client";

import React, { useRef } from "react";

// A short single choice as a row of tappable chips rather than a <select>:
// every option is visible at once, each is a 44px target, and a guest on a
// phone isn't sent into the OS picker to choose between four words.
//
// Radio semantics, with the roving tabindex a radio group is expected to have:
// Tab lands on the chosen chip (or the first), the arrow keys move and choose.
export default function ChoiceChips({
  labelId,
  options,
  value,
  onChange,
}: {
  /** The id of the visible label that names the group. */
  labelId: string;
  options: { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const current = Math.max(
    0,
    options.findIndex((o) => o.value === value)
  );

  function onKeyDown(e: React.KeyboardEvent, i: number) {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (i + step + options.length) % options.length;
    onChange(options[next].value);
    refs.current[next]?.focus();
  }

  return (
    <div className="choice-chips" role="radiogroup" aria-labelledby={labelId}>
      {options.map((o, i) => {
        const checked = o.value === value;
        return (
          <button
            key={o.value || "_none"}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={i === current ? 0 : -1}
            className="choice-chip"
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => onKeyDown(e, i)}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

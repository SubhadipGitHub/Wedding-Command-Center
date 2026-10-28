"use client";

import React, { useEffect, useState } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { ThemeChoice, applyThemeChoice, readThemeChoice } from "../lib/theme";

// Light / system / dark, as a three-way segmented control.
//
// It renders nothing until mounted. The server has no idea what this browser
// prefers, so rendering a guess would either flash or mismatch on hydration —
// and the pre-paint script in the layout has already set the real theme by the
// time this appears, so there is nothing to flash.

const OPTIONS: { value: ThemeChoice; label: string; Icon: React.ComponentType<{ size?: number }> }[] = [
  { value: "light", label: "Light", Icon: Sun },
  { value: "system", label: "Match my device", Icon: Monitor },
  { value: "dark", label: "Dark", Icon: Moon },
];

// `cycle` is the same control folded into one button for the deck's icon
// rail, which has 76px for it: each press moves to the next of the three, and
// the label always says where it is now and where the next press goes.
export default function ThemeToggle({ compact = false, cycle = false }: { compact?: boolean; cycle?: boolean }) {
  const [choice, setChoice] = useState<ThemeChoice | null>(null);

  useEffect(() => {
    setChoice(readThemeChoice());
  }, []);

  if (choice === null && cycle) {
    return <span className="theme-cycle-btn" style={{ visibility: "hidden" }} aria-hidden="true" />;
  }
  if (choice === null) {
    // Reserve the space so nothing jumps when it appears.
    return <div className="theme-toggle" style={{ visibility: "hidden" }} aria-hidden="true">
      {OPTIONS.map((o) => <span key={o.value} className="theme-toggle-btn" />)}
    </div>;
  }

  if (cycle) {
    const i = OPTIONS.findIndex((o) => o.value === choice);
    const current = OPTIONS[i < 0 ? 1 : i];
    const next = OPTIONS[((i < 0 ? 1 : i) + 1) % OPTIONS.length];
    const label = `Colour theme: ${current.label}. Switch to ${next.label}`;
    return (
      <button
        type="button"
        className="theme-cycle-btn"
        aria-label={label}
        title={label}
        onClick={() => {
          setChoice(next.value);
          applyThemeChoice(next.value);
        }}
      >
        <current.Icon size={16} />
      </button>
    );
  }

  return (
    <div className="theme-toggle" role="group" aria-label="Colour theme">
      {OPTIONS.map(({ value, label, Icon }) => (
        <button
          key={value}
          type="button"
          className="theme-toggle-btn"
          aria-pressed={choice === value}
          aria-label={label}
          title={label}
          onClick={() => {
            setChoice(value);
            applyThemeChoice(value);
          }}
        >
          <Icon size={compact ? 13 : 14} />
        </button>
      ))}
    </div>
  );
}

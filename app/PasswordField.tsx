"use client";

import React, { useEffect, useId, useState } from "react";
import { Check, Eye, EyeOff, Lock, X } from "lucide-react";
import { input } from "../lib/ui";
import { checkPassword } from "../lib/passwordPolicy";

// A password input that says what it wants before you get it wrong.
//
// The checklist appears once there's something to check and disappears once
// every rule is met, so a strong password isn't nagged at. `onValidityChange`
// lets the form disable its submit button rather than letting a round trip
// fail on something we already know.

export default function PasswordField({
  label,
  value,
  onChange,
  onValidityChange,
  autoComplete = "new-password",
  placeholder,
  showRules = true,
  required = true,
  className,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  onValidityChange?: (ok: boolean) => void;
  autoComplete?: string;
  placeholder?: string;
  showRules?: boolean;
  required?: boolean;
  // Swaps the shared `input` look for a caller's own class. The sign-in screen
  // styles its fields in a stylesheet so they can carry focus and error
  // states; an inline style would win over any rule it wrote, so the two have
  // to be alternatives rather than layers. Everywhere else leaves this unset
  // and gets the deck's ordinary input.
  className?: string;
}) {
  const [visible, setVisible] = useState(false);
  const listId = useId();
  const check = checkPassword(value);

  // Reported from an effect, not during render: setting a parent's state while
  // a child renders is the "cannot update a component while rendering a
  // different component" warning.
  useEffect(() => {
    onValidityChange?.(check.ok);
    // `onValidityChange` is usually an inline function, so depending on it here
    // would fire this every render. The boolean is the only thing that matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [check.ok]);

  const showList = showRules && value.length > 0 && !check.ok;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
      <span style={{ fontSize: 12, color: "var(--color-text-muted)", display: "flex", alignItems: "center", gap: 5 }}>
        <Lock size={13} /> {label}
      </span>
      <div style={{ position: "relative", display: "flex" }}>
        <input
          className={className}
          style={className ? { width: "100%", paddingRight: 38 } : { ...input, width: "100%", paddingRight: 38 }}
          type={visible ? "text" : "password"}
          required={required}
          autoComplete={autoComplete}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-describedby={showList ? listId : undefined}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? "Hide password" : "Show password"}
          style={{
            position: "absolute",
            right: 1,
            top: 1,
            bottom: 1,
            width: 34,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "none",
            border: "none",
            cursor: "pointer",
            color: "var(--color-text-faint)",
          }}
        >
          {visible ? <EyeOff size={15} /> : <Eye size={15} />}
        </button>
      </div>

      {showList && (
        <ul
          id={listId}
          className="fade-slide-down"
          style={{ listStyle: "none", margin: "2px 0 0", padding: 0, display: "flex", flexDirection: "column", gap: 3 }}
        >
          {check.results.map((r) => (
            <li
              key={r.id}
              style={{
                fontSize: 12,
                display: "flex",
                alignItems: "center",
                gap: 6,
                color: r.met ? "var(--color-success-fg)" : "var(--color-text-muted)",
              }}
            >
              {r.met ? <Check size={12} /> : <X size={12} style={{ opacity: 0.5 }} />}
              {r.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

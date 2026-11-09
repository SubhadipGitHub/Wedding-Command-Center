"use client";

import React from "react";
import { Info } from "lucide-react";
import { Modal } from "./ui";
import { ABOUT } from "./aboutContent";

// The About panel: what a tab is for and how each number on it is counted.
//
// A side panel on a laptop, so the page it explains stays in view beside it,
// and the usual bottom sheet on a phone. It is the shared Modal, so Escape,
// the focus trap and handing focus back to the About button come with it.
export function AboutPanel({
  open,
  onClose,
  tabKey,
  label,
  intro,
}: {
  open: boolean;
  onClose: () => void;
  tabKey: string;
  label: string;
  intro: string;
}) {
  const sections = ABOUT[tabKey] ?? [];
  return (
    <Modal open={open} onClose={onClose} title={`About ${label}`} icon={Info} maxWidth={440} side>
      <div className="about-panel">
        <p className="about-intro">{intro}</p>
        {sections.map((s) => (
          <section key={s.title} className="about-section">
            <h3>{s.title}</h3>
            {s.body.map((para, i) => (
              <p key={i}>{para}</p>
            ))}
          </section>
        ))}
      </div>
    </Modal>
  );
}

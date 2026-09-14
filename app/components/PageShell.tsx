"use client";

import React from "react";
import Link from "next/link";
import { ArrowLeft, HeartHandshake } from "lucide-react";
import ThemeToggle from "../ThemeToggle";

// The frame around the pages that are just words: Help, Privacy, Terms.
//
// These three are unlike everything else in the app. They are public — a guest
// or a driver can be sent one, and neither has an account — they are read
// rather than worked in, and they have no live data behind them at all. So they
// get a reading column rather than the deck's shell: one measure, generous
// leading, and nothing in the margins competing for attention.
//
// The same component renders inside the deck as a tab, where the chrome would
// be a second header inside a page that already has one. `bare` drops it.

export function PageShell({
  title,
  subtitle,
  updated,
  children,
  bare,
}: {
  title: string;
  subtitle?: string;
  /** ISO date this page was last meaningfully changed. Legal pages need it. */
  updated?: string;
  children: React.ReactNode;
  /** Rendered inside the deck, which supplies its own header and background. */
  bare?: boolean;
}) {
  const body = (
    <>
      {!bare && (
        <header style={{ marginBottom: 26 }}>
          <h1 style={{ fontFamily: "var(--font-heading)", fontSize: "clamp(26px, 5vw, 34px)", margin: "0 0 8px", lineHeight: 1.2 }}>
            {title}
          </h1>
          {subtitle && (
            <p style={{ color: "var(--color-text-muted)", fontSize: 15, lineHeight: 1.6, margin: 0 }}>{subtitle}</p>
          )}
          {updated && (
            <p style={{ color: "var(--color-text-faint)", fontSize: 12.5, margin: "10px 0 0" }}>
              Last updated{" "}
              {new Date(updated).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}
            </p>
          )}
        </header>
      )}
      {children}
    </>
  );

  if (bare) return <div className="prose-page">{body}</div>;

  return (
    <div style={{ minHeight: "100vh", background: "var(--color-bg)" }}>
      <div
        style={{
          maxWidth: 760,
          margin: "0 auto",
          padding: "clamp(20px, 5vw, 44px) clamp(16px, 5vw, 28px) 72px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 28 }}>
          <Link
            href="/"
            className="btn-anim"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 7,
              fontSize: 13.5,
              color: "var(--color-text-muted)",
              textDecoration: "none",
            }}
          >
            <ArrowLeft size={15} />
            <HeartHandshake size={15} color="var(--color-primary)" />
            Wedding Command Deck
          </Link>
          <ThemeToggle compact />
        </div>
        <div className="prose-page">{body}</div>
      </div>
    </div>
  );
}

/** A heading and its paragraphs. Numbered on the legal pages so a clause can be cited. */
export function Section({
  id,
  title,
  children,
}: {
  id?: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} style={{ marginBottom: 30 }}>
      <h2
        style={{
          fontFamily: "var(--font-heading)",
          fontSize: 19,
          margin: "0 0 10px",
          lineHeight: 1.3,
          // Anchored sections land under the sticky nothing, but a browser's
          // jump still crops the heading against the viewport edge.
          scrollMarginTop: 20,
        }}
      >
        {title}
      </h2>
      {children}
    </section>
  );
}

/**
 * The banner saying a page is accurate but not yet approved.
 *
 * On the legal pages this is not a formality. The words below describe what
 * this software actually does with people's data, which is the half a lawyer
 * cannot write without reading the code — but whether they are *sufficient*
 * under any particular jurisdiction's law is not a question this repository can
 * answer, and the banner says so rather than implying otherwise by silence.
 */
export function ReviewNotice({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        display: "flex",
        gap: 10,
        alignItems: "flex-start",
        background: "var(--color-warning-bg)",
        color: "var(--color-warning-fg)",
        border: "1px solid transparent",
        borderRadius: "var(--radius-md)",
        padding: "13px 15px",
        fontSize: 13.5,
        lineHeight: 1.55,
        marginBottom: 28,
      }}
    >
      <span>{children}</span>
    </div>
  );
}

"use client";

import React, { useEffect, useRef, useState } from "react";
import { ART_MANIFEST, type ArtName } from "./artManifest";

// The painted pieces of the invitation — Kalighat scenes, the toran, the paan
// leaves — and the line-art masks the page fills with theme colours. All of it
// is optional: `artManifest.ts` lists only what has been painted so far (see
// scripts/build-invite-art.mjs), and every slot that uses a piece passes the
// hand-drawn SVG it had before as the fallback. A missing piece is never
// requested, so a half-painted set costs nothing and never shows a hole.

export type { ArtName };

export function hasArt(name: ArtName): boolean {
  return !!ART_MANIFEST[name];
}

function srcSet(list: [number, string][]) {
  return list.map(([w, url]) => `${url} ${w}w`).join(", ");
}

/**
 * The CSS custom properties for every painted or masked piece used as a
 * background — `--art-obj-toran: url(…)` — set once on the page root so
 * globals.css can reach them without knowing the hashed file names. A piece
 * that doesn't exist yet gets no property, and every rule that reads one
 * falls back to `none`.
 */
export function artVars(): React.CSSProperties {
  const vars: Record<string, string> = {};
  for (const [name, entry] of Object.entries(ART_MANIFEST)) {
    if (!entry) continue;
    // The widest WebP: these are backgrounds sized by CSS, and each one is
    // only written at the one width it needs.
    const url = entry.webp[entry.webp.length - 1]?.[1];
    if (url) vars[`--art-${name}`] = `url("${url}")`;
  }
  return vars as React.CSSProperties;
}

/**
 * One painted piece as a responsive <picture>: AVIF where the browser takes
 * it, WebP otherwise, with its real aspect ratio so nothing shifts as it
 * arrives. Decorative — the words around it say what it shows.
 */
export function ArtImage({
  name,
  sizes,
  className,
  style,
  priority = false,
  fallback = null,
}: {
  name: ArtName;
  /** The usual `sizes` attribute: how wide this is drawn at each breakpoint. */
  sizes: string;
  className?: string;
  style?: React.CSSProperties;
  /** Fetch it straight away (the one image above the fold), not lazily. */
  priority?: boolean;
  /** Shown when the piece hasn't been painted yet, or fails to load. */
  fallback?: React.ReactNode;
}) {
  const entry = ART_MANIFEST[name];
  const [broken, setBroken] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  // Same reasoning as the hero photo: a failure during page load fires
  // before React attaches onError.
  useEffect(() => {
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth === 0) setBroken(true);
  }, [name]);

  if (!entry || broken) return <>{fallback}</>;
  const largest = entry.webp[entry.webp.length - 1];
  return (
    <picture className={className} style={style}>
      {entry.avif.length > 0 && <source type="image/avif" srcSet={srcSet(entry.avif)} sizes={sizes} />}
      <source type="image/webp" srcSet={srcSet(entry.webp)} sizes={sizes} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={imgRef}
        src={largest[1]}
        alt=""
        aria-hidden
        width={entry.w}
        height={entry.h}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : "auto"}
        decoding="async"
        draggable={false}
        onError={() => setBroken(true)}
      />
    </picture>
  );
}

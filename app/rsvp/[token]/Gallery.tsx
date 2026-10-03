"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import SwipeTrack from "./SwipeTrack";
import { InkRule } from "./Parchment";
import type { GalleryRow } from "./invitation";
import { hasArt } from "./InviteArt";

// "Our moments": the couple's photos in the same one-frame swipe as the
// ceremonies, and full screen on a tap. A photo whose link has died simply
// drops out rather than leaving a broken frame on someone's invitation.

export default function Gallery({ items }: { items: GalleryRow[] }) {
  const [broken, setBroken] = useState<Set<string>>(() => new Set());
  const photos = useMemo(() => items.filter((p) => !broken.has(p.image_url)), [items, broken]);
  const [open, setOpen] = useState<number | null>(null);
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  function drop(url: string) {
    setBroken((prev) => (prev.has(url) ? prev : new Set(prev).add(url)));
  }

  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    if (open !== null && !d.open) d.showModal();
    if (open === null && d.open) d.close();
  }, [open]);

  if (photos.length === 0) return null;
  const current = open !== null ? photos[Math.min(open, photos.length - 1)] : null;

  return (
    <section className="invite-section reveal" aria-labelledby="gallery-title">
      <InkRule />
      <div className="invite-eyebrow">A few of our favourite days</div>
      <h2 id="gallery-title" className="invite-section-title">
        Our moments
      </h2>

      <SwipeTrack
        count={photos.length}
        label="Photos of the couple"
        slideLabel={(i) => photos[i].caption || `Photo ${i + 1}`}
        renderSlide={(i) => {
          const p = photos[i];
          return (
            <figure className="gallery-frame">
              <button
                type="button"
                className="gallery-open"
                onClick={() => setOpen(i)}
                aria-label={`Open ${p.caption || `photo ${i + 1}`} full screen`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {hasArt("mask-shola-arch") && <span className="gallery-crown" aria-hidden />}
                <img
                  src={p.image_url}
                  alt={p.caption || ""}
                  loading="lazy"
                  decoding="async"
                  onError={() => drop(p.image_url)}
                />
              </button>
              {p.caption && <figcaption>{p.caption}</figcaption>}
            </figure>
          );
        }}
      />

      <dialog
        ref={dialogRef}
        className="gallery-lightbox"
        onClose={() => setOpen(null)}
        onClick={(e) => {
          // A tap on the dark backdrop closes it; a tap on the photo doesn't.
          const t = e.target as HTMLElement;
          if (t === e.currentTarget || t.classList.contains("gallery-lightbox-inner")) setOpen(null);
        }}
        aria-label="Photo"
      >
        {current && open !== null && (
          <div className="gallery-lightbox-inner">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={current.image_url} alt={current.caption || ""} />
            {current.caption && <p>{current.caption}</p>}
            <button type="button" className="gallery-lightbox-close" onClick={() => setOpen(null)} aria-label="Close">
              <X size={20} />
            </button>
            {photos.length > 1 && (
              <>
                <button
                  type="button"
                  className="gallery-lightbox-nav is-prev"
                  onClick={() => setOpen((open - 1 + photos.length) % photos.length)}
                  aria-label="Previous photo"
                >
                  <ChevronLeft size={22} />
                </button>
                <button
                  type="button"
                  className="gallery-lightbox-nav is-next"
                  onClick={() => setOpen((open + 1) % photos.length)}
                  aria-label="Next photo"
                >
                  <ChevronRight size={22} />
                </button>
              </>
            )}
          </div>
        )}
      </dialog>
    </section>
  );
}

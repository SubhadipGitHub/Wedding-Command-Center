"use client";

import React, { useEffect, useState } from "react";

// The driver's face, in the three places it appears: their own profile, the
// guest's ride card and the family's driver table.
//
// A photo is never guaranteed — a driver may not have taken one, the migration
// may not be applied, and a `data:` URL long enough to be truncated somewhere
// would fail to decode. So the fallback is not a placeholder icon but the
// driver's initials on the brand gradient, which reads as deliberate at every
// size and never leaves a grey hole on a guest's phone at midnight.

function initials(name: string): string {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export default function DriverPhoto({
  name,
  photoUrl,
  size = 44,
  ring = false,
}: {
  name: string;
  photoUrl?: string | null;
  size?: number;
  /** A gold halo. Used where the photo is the point of the card, not a row icon. */
  ring?: boolean;
}) {
  const [failed, setFailed] = useState(false);

  // A driver who replaces their photo must not keep showing the broken one.
  useEffect(() => setFailed(false), [photoUrl]);

  const showImage = !!photoUrl && !failed;

  return (
    <div
      className={`driver-photo${ring ? " driver-photo-ring" : ""}`}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }}
      title={name}
      aria-label={name}
    >
      {initials(name)}
      {showImage && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photoUrl as string} alt="" onError={() => setFailed(true)} />
      )}
    </div>
  );
}

"use client";

import React, { useEffect, useRef, useState } from "react";

// One illustration per guest category. The hand-drawn art is inline rather
// than loaded as files so the RSVP page stays a single request and the
// artwork picks up the same palette as the rest of the page. A real photo
// per category is optional — set below — and falls back to that art if the
// URL is missing or fails to load.
export const CATEGORY_GREETING: Record<string, string> = {
  family: "It wouldn't be a wedding without family.",
  friends: "The friends who made us who we are.",
  colleagues: "The people we share our working days with.",
  others: "We'd love to celebrate with you.",
};

const CATEGORY_IMAGE_URL: Record<string, string> = {
  friends:
    "https://media.istockphoto.com/id/1173780314/vector/friends.jpg?s=612x612&w=0&k=20&c=PPBl_BRTqW3OyyBUzKO-tT3E6pONGZE0Xg1usLsrm18=",
  family:
    "https://static.vecteezy.com/system/resources/previews/014/939/382/non_2x/happy-family-portrait-with-kids-parent-love-modern-flat-illustration-vector.jpg",
  colleagues:
    "https://media.istockphoto.com/id/2170189462/vector/team-celebrates-business-success-happy-people-give-high-five-for-corporate-win-coworkers.jpg?s=612x612&w=0&k=20&c=E_e97f69-_BimdmScGMXA26dJZUMmO2aVY4WRukuOss=",
  others:
    "https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQACs5V7NA1XH4eopeFVMnN8hQqzoFcEF-KxTWakGMyJDWp9uSHbCEhDnk&s=10",
};

const PRIMARY = "var(--color-primary)";
const ACCENT = "var(--color-accent)";
const LIGHT = "var(--color-accent-light)";
const LINE = "var(--color-primary-light)";

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <svg viewBox="0 0 220 120" role="img" style={{ width: "100%", maxWidth: 260, height: "auto" }}>
      {children}
    </svg>
  );
}

// A row of figures — the head/shoulders shape is shared, the arrangement is
// what tells the four categories apart.
function Person({ x, y, s = 1, fill = PRIMARY }: { x: number; y: number; s?: number; fill?: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <circle cx="0" cy="-16" r="9" fill={fill} />
      <path d="M-14 8 A14 16 0 0 1 14 8 Z" fill={fill} />
    </g>
  );
}

function FamilyArt() {
  return (
    <Frame>
      <ellipse cx="110" cy="102" rx="86" ry="10" fill={LIGHT} />
      <Person x={70} y={86} s={1.15} />
      <Person x={150} y={86} s={1.15} fill={LINE} />
      <Person x={94} y={94} s={0.72} fill={ACCENT} />
      <Person x={126} y={94} s={0.72} fill={ACCENT} />
      {/* a shared roof — the household */}
      <path d="M40 52 L110 16 L180 52" fill="none" stroke={ACCENT} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M110 28 l5 9 10 1 -7.5 7 2 10 -9.5-5 -9.5 5 2-10 -7.5-7 10-1 Z" fill={ACCENT} opacity="0.55" />
    </Frame>
  );
}

function FriendsArt() {
  return (
    <Frame>
      <ellipse cx="110" cy="102" rx="86" ry="10" fill={LIGHT} />
      {/* arms across shoulders */}
      <path d="M46 74 Q110 52 174 74" fill="none" stroke={ACCENT} strokeWidth="5" strokeLinecap="round" />
      <Person x={56} y={90} s={1.05} fill={LINE} />
      <Person x={110} y={86} s={1.15} />
      <Person x={164} y={90} s={1.05} fill={LINE} />
      {/* confetti */}
      <circle cx="34" cy="34" r="4" fill={ACCENT} opacity="0.7" />
      <circle cx="186" cy="30" r="5" fill={PRIMARY} opacity="0.45" />
      <circle cx="150" cy="20" r="3.5" fill={ACCENT} opacity="0.7" />
      <circle cx="72" cy="22" r="3" fill={PRIMARY} opacity="0.4" />
    </Frame>
  );
}

function ColleaguesArt() {
  return (
    <Frame>
      <ellipse cx="110" cy="102" rx="86" ry="10" fill={LIGHT} />
      {/* the table everyone gathers round */}
      <rect x="52" y="76" width="116" height="8" rx="4" fill={ACCENT} opacity="0.65" />
      <Person x={74} y={72} s={0.95} />
      <Person x={110} y={70} s={1.05} fill={LINE} />
      <Person x={146} y={72} s={0.95} />
      {/* lanyard badge */}
      <rect x="98" y="88" width="24" height="16" rx="3" fill="var(--color-surface)" stroke={PRIMARY} strokeWidth="2" />
      <line x1="103" y1="94" x2="117" y2="94" stroke={ACCENT} strokeWidth="2" strokeLinecap="round" />
      <line x1="103" y1="99" x2="113" y2="99" stroke={ACCENT} strokeWidth="2" strokeLinecap="round" />
    </Frame>
  );
}

function OthersArt() {
  return (
    <Frame>
      <ellipse cx="110" cy="102" rx="86" ry="10" fill={LIGHT} />
      <Person x={110} y={94} s={1.15} />
      {/* an open invitation */}
      <path d="M64 16 h92 v34 h-92 Z" fill="var(--color-surface)" stroke={ACCENT} strokeWidth="3" strokeLinejoin="round" />
      <path d="M64 16 l46 24 46-24" fill="none" stroke={ACCENT} strokeWidth="3" strokeLinejoin="round" />
      <path d="M110 42 l4 7 8 1 -6 5.5 1.6 8 -7.6-4 -7.6 4 1.6-8 -6-5.5 8-1 Z" fill={PRIMARY} opacity="0.5" />
    </Frame>
  );
}

const ART: Record<string, () => React.ReactElement> = {
  family: FamilyArt,
  friends: FriendsArt,
  colleagues: ColleaguesArt,
  others: OthersArt,
};

// A real photo when one is configured, the hand-drawn art otherwise — and the
// art again if the photo fails, so a dead link never leaves a blank space on
// someone's invitation.
function CategoryPhoto({ url, fallback }: { url: string; fallback: React.ReactElement }) {
  const [broken, setBroken] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  // An image that failed before hydration has already fired its error event
  // by the time React attaches the handler, so check it on mount too.
  useEffect(() => {
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth === 0) setBroken(true);
  }, [url]);

  if (broken) return fallback;
  return (
    <img
      ref={imgRef}
      src={url}
      alt=""
      loading="lazy"
      onError={() => setBroken(true)}
      style={{
        width: "100%",
        maxWidth: 260,
        aspectRatio: "220 / 120",
        objectFit: "cover",
        borderRadius: "var(--radius-md)",
        display: "block",
      }}
    />
  );
}

export default function CategoryArt({ category }: { category: string | null }) {
  const key = (category || "others").toLowerCase();
  const Art = ART[key] || OthersArt;
  const imageUrl = CATEGORY_IMAGE_URL[key];
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
      {imageUrl ? <CategoryPhoto url={imageUrl} fallback={<Art />} /> : <Art />}
      <div style={{ fontSize: 13.5, color: "var(--color-text-muted)", fontStyle: "italic" }}>
        {CATEGORY_GREETING[key] || CATEGORY_GREETING.others}
      </div>
    </div>
  );
}

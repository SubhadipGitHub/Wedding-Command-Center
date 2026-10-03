import React, { useId } from "react";

// The small Bengali motifs that run through the invitation, drawn inline so
// they take their colours from the theme and can move: the Prajapati
// butterfly that sits on every Bengali wedding card, the diya and its flame,
// the marigold, shankha-pola bangles, alpana and the shola rosette. Each one
// is also the fallback for its painted counterpart (InviteArt), so the page
// looks finished before any painting arrives.
//
// All decorative: aria-hidden throughout. Animation lives in globals.css and
// stops under prefers-reduced-motion.

const svgBase = { "aria-hidden": true, focusable: "false" } as const;

/** The Prajapati — the butterfly that stands for the god of marriage. */
// Two colourways: red and saffron for a pale page, gold and white for one
// flying over the hero's maroon or a photo, where red would disappear.
const WING_TONES = {
  rich: ["var(--color-primary)", "var(--color-accent)", "var(--color-primary-dark)", "var(--color-gold-leaf)", "var(--color-gold-leaf)"],
  light: ["var(--color-gold-leaf)", "var(--shola)", "var(--color-accent)", "var(--shola)", "var(--color-primary)"],
} as const;

export function Prajapati({
  size = 28,
  flap = false,
  tone = "rich",
  className,
}: {
  size?: number;
  /** Wings beat (the loader, the butterflies over the hero). */
  flap?: boolean;
  tone?: keyof typeof WING_TONES;
  className?: string;
}) {
  const [upper, upperInner, lower, lowerInner, spots] = WING_TONES[tone];
  const wing = (
    <>
      <path d="M32 23 C27 9 13 2 6 6 C-1 11 4 25 31 27 Z" fill={upper} />
      <path d="M29 22 C25 13 16 8 11 10 C6 13 10 21 28 24 Z" fill={upperInner} />
      <path d="M31 27 C21 28 9 35 12 42 C15 48 26 43 31 31 Z" fill={lower} />
      <path d="M29 30 C22 32 15 36 16 40 C18 43 25 39 29 32 Z" fill={lowerInner} opacity="0.85" />
      <circle cx="12" cy="10" r="1.6" fill={spots} />
      <circle cx="18" cy="8" r="1.2" fill={spots} />
      <circle cx="8" cy="15" r="1.2" fill={spots} />
      <circle cx="20" cy="17" r="2" fill={tone === "rich" ? "var(--color-primary)" : "var(--color-primary-dark)"} />
    </>
  );
  return (
    <svg
      {...svgBase}
      className={`prajapati${flap ? " is-flapping" : ""}${className ? ` ${className}` : ""}`}
      viewBox="0 0 64 48"
      width={size}
      height={(size * 48) / 64}
    >
      <g className="prajapati-wing prajapati-wing--l">{wing}</g>
      <g transform="translate(64 0) scale(-1 1)">
        <g className="prajapati-wing prajapati-wing--r">{wing}</g>
      </g>
      <ellipse cx="32" cy="27" rx="2.4" ry="12" fill="var(--color-primary-dark)" />
      <circle cx="32" cy="14.5" r="2.6" fill="var(--color-primary-dark)" />
      <path
        d="M31 13 Q27 5 24 4 M33 13 Q37 5 40 4"
        fill="none"
        stroke="var(--color-primary-dark)"
        strokeWidth="1.1"
        strokeLinecap="round"
      />
      <circle cx="24" cy="4" r="1.3" fill="var(--color-gold-leaf)" />
      <circle cx="40" cy="4" r="1.3" fill="var(--color-gold-leaf)" />
    </svg>
  );
}

/** A diya's flame: a teardrop with a pale core that flickers from its base. */
export function Flame({ className }: { className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg {...svgBase} className={`diya-flame${className ? ` ${className}` : ""}`} viewBox="0 0 20 34">
      <defs>
        <radialGradient id={`glow-${id}`} cx="50%" cy="62%" r="50%">
          <stop offset="0%" style={{ stopColor: "var(--color-gold-leaf)", stopOpacity: 0.55 }} />
          <stop offset="100%" style={{ stopColor: "var(--color-gold-leaf)", stopOpacity: 0 }} />
        </radialGradient>
      </defs>
      <circle cx="10" cy="22" r="10" fill={`url(#glow-${id})`} />
      <path d="M10 2 C14 10 17 15 16 22 C15 28 12 31 10 31 C8 31 5 28 4 22 C3 15 6 10 10 2 Z" fill="var(--color-accent)" />
      <path d="M10 12 C12 17 13 20 12.5 24 C12 27.5 11 29 10 29 C9 29 8 27.5 7.5 24 C7 20 8 17 10 12 Z" fill="var(--color-on-primary)" opacity="0.92" />
    </svg>
  );
}

/**
 * A clay diya with its flame. `painted` swaps the SVG bowl for the painted
 * lamp, drawn as a CSS background (--art-obj-diya) so a lamp in a part of the
 * page a phone never shows is never downloaded on one.
 */
export function Diya({ painted = false, className }: { painted?: boolean; className?: string }) {
  return (
    <span className={`diya${className ? ` ${className}` : ""}`} aria-hidden>
      <Flame />
      <span className={`diya-body${painted ? " is-painted" : ""}`}>
        {!painted && (
          <svg {...svgBase} viewBox="0 0 60 30">
            <path d="M3 8 Q30 36 57 8 Q47 4 30 5 Q13 4 3 8 Z" fill="var(--terracotta)" />
            <path d="M3 8 Q13 4 30 5 Q47 4 57 8 Q47 11 30 11 Q13 11 3 8 Z" fill="var(--terracotta-deep)" />
            <path d="M52 7 L60 4 L56 10 Z" fill="var(--terracotta)" />
            {[14, 22, 30, 38, 46].map((x) => (
              <circle key={x} cx={x} cy={16 + (x === 30 ? 2 : x === 22 || x === 38 ? 1.5 : 0)} r="1.4" fill="var(--color-gold-leaf)" />
            ))}
          </svg>
        )}
      </span>
    </span>
  );
}

/** A marigold head — the swipe dot for a ceremony, filled once the guest says yes. */
export function Marigold({ on, size = 18 }: { on: boolean; size?: number }) {
  return (
    <svg {...svgBase} className={`marigold${on ? " is-on" : ""}`} viewBox="-10 -10 20 20" width={size} height={size}>
      {Array.from({ length: 10 }, (_, i) => {
        const a = (i * 36 * Math.PI) / 180;
        return (
          <circle
            key={i}
            cx={(6 * Math.cos(a)).toFixed(2)}
            cy={(6 * Math.sin(a)).toFixed(2)}
            r="3.4"
            className="marigold-petal"
          />
        );
      })}
      <circle r="4.6" className="marigold-heart" />
      <circle r="2" className="marigold-eye" />
    </svg>
  );
}

/** A shankha (white conch) bangle stacked on a pola (red coral) one. Takes currentColor for the shankha. */
export function ShankhaPola({ size = 15 }: { size?: number }) {
  return (
    <svg {...svgBase} viewBox="0 0 24 24" width={size} height={size} style={{ flexShrink: 0 }}>
      <ellipse cx="12" cy="9" rx="9" ry="4.2" fill="none" stroke="currentColor" strokeWidth="2.4" />
      <ellipse cx="12" cy="15" rx="9" ry="4.2" fill="none" stroke="var(--color-gold-leaf)" strokeWidth="2.4" />
      {[6, 10, 14, 18].map((x) => (
        <circle key={x} cx={x} cy={x === 6 || x === 18 ? 7.6 : 5.1} r="0.9" fill="currentColor" />
      ))}
    </svg>
  );
}

/** A quarter of an alpana, growing out of the top-left corner. In currentColor. */
export function AlpanaCorner({ className }: { className?: string }) {
  const petals = [12, 30, 48, 66, 84].map((deg) => (deg * Math.PI) / 180);
  return (
    <svg {...svgBase} className={className} viewBox="0 0 200 200" fill="none" stroke="currentColor" strokeLinecap="round">
      <path d="M0 52 A52 52 0 0 0 52 0" strokeWidth="3" />
      <path d="M0 84 A84 84 0 0 0 84 0" strokeWidth="1.6" strokeDasharray="1 7" />
      <path d="M0 150 A150 150 0 0 0 150 0" strokeWidth="2.4" />
      <path d="M0 166 A166 166 0 0 0 166 0" strokeWidth="1.2" strokeDasharray="2 9" />
      {petals.map((a, i) => {
        const x = Math.cos(a) * 117;
        const y = Math.sin(a) * 117;
        const deg = (a * 180) / Math.PI;
        return (
          <g key={i} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${(deg - 90).toFixed(1)})`}>
            <path d="M0 -26 C11 -14 11 8 0 24 C-11 8 -11 -14 0 -26 Z" strokeWidth="2.2" />
            <path d="M0 -14 C4 -6 4 6 0 12 C-4 6 -4 -6 0 -14 Z" strokeWidth="1.4" />
            <circle cx="0" cy="34" r="2.4" fill="currentColor" stroke="none" />
          </g>
        );
      })}
      {/* the lotus in the corner itself */}
      <g transform="translate(18 18) rotate(45)">
        <path d="M0 -20 C8 -10 8 6 0 14 C-8 6 -8 -10 0 -20 Z" fill="currentColor" stroke="none" opacity="0.55" />
        <path d="M-4 12 C-16 10 -22 0 -22 -6 C-12 -6 -6 2 -4 12 Z M4 12 C16 10 22 0 22 -6 C12 -6 6 2 4 12 Z" fill="currentColor" stroke="none" opacity="0.4" />
      </g>
      {Array.from({ length: 9 }, (_, i) => {
        const a = ((i * 10 + 5) * Math.PI) / 180;
        return <circle key={i} cx={(Math.cos(a) * 183).toFixed(1)} cy={(Math.sin(a) * 183).toFixed(1)} r="1.8" fill="currentColor" stroke="none" />;
      })}
    </svg>
  );
}

/** A full circular alpana: a lotus ringed by petals and dots. In currentColor. */
export function AlpanaMandala({ className }: { className?: string }) {
  const ring = (n: number, r: number, render: (i: number) => React.ReactNode) =>
    Array.from({ length: n }, (_, i) => (
      <g key={`${r}-${i}`} transform={`rotate(${(360 / n) * i}) translate(0 ${-r})`}>
        {render(i)}
      </g>
    ));
  return (
    <svg {...svgBase} className={className} viewBox="-100 -100 200 200" fill="none" stroke="currentColor" strokeLinecap="round">
      <circle r="16" strokeWidth="2" />
      <circle r="5" fill="currentColor" stroke="none" />
      {ring(8, 26, () => <path d="M0 -12 C7 -4 7 6 0 12 C-7 6 -7 -4 0 -12 Z" strokeWidth="2" />)}
      <circle r="42" strokeWidth="1.4" strokeDasharray="1 6" />
      {ring(16, 58, () => <path d="M0 -14 C8 -4 6 8 0 14 C-6 8 -8 -4 0 -14 Z" strokeWidth="1.8" />)}
      <circle r="76" strokeWidth="2.2" />
      {ring(32, 86, () => <circle r="2.2" fill="currentColor" stroke="none" />)}
      {ring(16, 95, (i) => (i % 2 ? <path d="M-4 3 Q0 -6 4 3" strokeWidth="1.6" /> : <circle r="1.4" fill="currentColor" stroke="none" />))}
    </svg>
  );
}

/** A scalloped shola rosette — the ground for a date stamp. */
export function Rosette({ className }: { className?: string }) {
  const n = 16;
  let d = "";
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2;
    const a1 = ((i + 1) / n) * Math.PI * 2;
    const am = (a0 + a1) / 2;
    const p = (a: number, r: number) => `${(Math.cos(a) * r).toFixed(2)} ${(Math.sin(a) * r).toFixed(2)}`;
    d += `${i === 0 ? "M" : "L"}${p(a0, 44)} Q${p(am, 52)} ${p(a1, 44)} `;
  }
  return (
    <svg {...svgBase} className={className} viewBox="-50 -50 100 100">
      <path d={d + "Z"} fill="var(--color-surface)" stroke="var(--color-accent)" strokeWidth="1.6" />
      <circle r="38" fill="none" stroke="var(--color-accent)" strokeWidth="0.9" strokeDasharray="1.5 3" />
    </svg>
  );
}

/** One betel leaf, pointing up — the half of the pair the bride hides behind. */
export function PaanLeaf({ className }: { className?: string }) {
  return (
    <svg {...svgBase} className={className} viewBox="0 0 70 92" preserveAspectRatio="xMidYMid slice">
      <path
        d="M35 3 C50 17 68 39 63 63 C59 80 45 87 35 79 C25 87 11 80 7 63 C2 39 20 17 35 3 Z"
        fill="var(--leaf)"
        stroke="var(--leaf-deep)"
        strokeWidth="1.4"
      />
      <path d="M35 7 C38 30 37 58 35 84" fill="none" stroke="var(--color-gold-leaf)" strokeWidth="1.6" strokeLinecap="round" />
      {[22, 36, 50, 62].map((y, i) => (
        <g key={y} fill="none" stroke="var(--color-gold-leaf)" strokeWidth="1.1" strokeLinecap="round" opacity="0.85">
          <path d={`M36 ${y} C44 ${y + 2} 52 ${y + 8 + i} 56 ${y + 16 + i}`} />
          <path d={`M35 ${y} C27 ${y + 2} 19 ${y + 8 + i} 14 ${y + 16 + i}`} />
        </g>
      ))}
      <path d="M35 80 L35 92" stroke="var(--leaf-deep)" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}

/**
 * A marigold-and-mango-leaf toran as one repeating SVG pattern, for before
 * the painted toran arrives. Fills whatever width it is given.
 */
export function ToranPattern({ className }: { className?: string }) {
  const id = `toran-${useId().replace(/:/g, "")}`;
  const string = (x: number, n: number) =>
    Array.from({ length: n }, (_, i) => (
      <circle
        key={`${x}-${i}`}
        cx={x}
        cy={14 + i * 9}
        r={i === n - 1 ? 4.6 : 4.2}
        fill={i % 2 ? "var(--color-gold-leaf)" : "var(--color-accent)"}
        stroke="var(--marigold-edge)"
        strokeWidth="0.8"
      />
    ));
  return (
    <svg {...svgBase} className={className} preserveAspectRatio="none">
      <defs>
        <pattern id={id} width="88" height="64" patternUnits="userSpaceOnUse">
          <path d="M0 6 Q22 22 44 6 Q66 22 88 6" fill="none" stroke="var(--color-primary-dark)" strokeWidth="1.6" />
          {/* mango leaves in the dips */}
          <path d="M22 14 C28 22 28 34 22 42 C16 34 16 22 22 14 Z" fill="var(--leaf)" stroke="var(--leaf-deep)" strokeWidth="0.8" />
          <path d="M66 14 C72 22 72 34 66 42 C60 34 60 22 66 14 Z" fill="var(--leaf)" stroke="var(--leaf-deep)" strokeWidth="0.8" />
          <path d="M22 16 L22 40 M66 16 L66 40" stroke="var(--leaf-deep)" strokeWidth="0.7" />
          {string(0, 5)}
          {string(44, 4)}
          {string(88, 5)}
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}

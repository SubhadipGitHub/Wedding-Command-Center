import React from "react";
import { ArtImage, type ArtName } from "./InviteArt";

// One banner per ceremony — what a guest sees when an event has no photo set,
// so an invitation never looks half-built. A painted Kalighat scene of that
// ceremony when one has been delivered (scripts/invite-art/BRIEF.md), and the
// hand-drawn SVG below otherwise, which takes the page's palette.
//
// The ceremonies are a Bengali wedding's: Ashirbad, Aiburobhat, Gaye Holud,
// Biye, Bou Bhaat — plus the Mehendi, Sangeet and Reception many families now
// add. Haldi and Wedding are the same ceremonies under their other names.

const PRIMARY = "var(--color-primary)";
const ACCENT = "var(--color-accent)";
const LIGHT = "var(--color-accent-light)";
const LINE = "var(--color-primary-light)";
const SURFACE = "var(--color-surface)";

// A short line of colour under the event name. Keyed the same way the art is.
export const EVENT_TAGLINE: Record<string, string> = {
  ashirbad: "The elders' blessings, with paddy and durba grass.",
  aiburobhat: "One last bachelor feast, cooked with love.",
  mehendi: "Henna, gossip, and hands that stay still for hours.",
  "gaye-holud": "Turmeric, laughter, and a fair bit of mess.",
  sangeet: "The night everyone claims they can dance.",
  biye: "The vows, the fire, the moment itself.",
  "bou-bhaat": "The new bride serves the rice, and everyone stays for seconds.",
  reception: "Dinner, photographs, and the last of the confetti.",
  celebration: "Four days of us, with you in them.",
  default: "We'd love you there for this one.",
};

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <svg
      viewBox="0 0 320 120"
      role="img"
      aria-hidden="true"
      preserveAspectRatio="xMidYMid meet"
      style={{ width: "100%", height: "100%", display: "block" }}
    >
      {children}
    </svg>
  );
}

// The same head-and-shoulders primitive CategoryArt uses, so the two sets of
// artwork on this page read as one hand.
function Person({ x, y, s = 1, fill = PRIMARY }: { x: number; y: number; s?: number; fill?: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <circle cx="0" cy="-16" r="9" fill={fill} />
      <path d="M-14 8 A14 16 0 0 1 14 8 Z" fill={fill} />
    </g>
  );
}

// A string of hanging leaves/flowers along the top edge — the one motif every
// banner shares, so the cards sit together as a set.
function Bunting({ opacity = 0.55 }: { opacity?: number }) {
  return (
    <g opacity={opacity}>
      <path d="M0 10 Q80 30 160 12 Q240 -6 320 14" fill="none" stroke={ACCENT} strokeWidth="2.5" />
      {[26, 62, 98, 134, 170, 206, 242, 278].map((x, i) => (
        <g key={x}>
          <line x1={x} y1={16 + (i % 2) * 3} x2={x} y2={26 + (i % 2) * 3} stroke={ACCENT} strokeWidth="1.6" />
          <circle cx={x} cy={30 + (i % 2) * 3} r={i % 2 ? 4 : 5} fill={i % 3 === 0 ? PRIMARY : ACCENT} opacity="0.75" />
        </g>
      ))}
    </g>
  );
}

function MehendiArt() {
  return (
    <Frame>
      <Bunting />
      {/* an open palm, patterned */}
      <path
        d="M132 108 v-30 q0-8 8-8 h34 q8 0 8 8 v30 Z"
        fill={SURFACE}
        stroke={PRIMARY}
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <path d="M140 70 v-22 a5 5 0 0 1 10 0 v22" fill="none" stroke={PRIMARY} strokeWidth="2.5" />
      <path d="M154 70 v-30 a5 5 0 0 1 10 0 v30" fill="none" stroke={PRIMARY} strokeWidth="2.5" />
      <path d="M168 70 v-24 a5 5 0 0 1 10 0 v24" fill="none" stroke={PRIMARY} strokeWidth="2.5" />
      <path d="M132 84 l-14-10 a5 5 0 0 1 6-8 l10 8" fill="none" stroke={PRIMARY} strokeWidth="2.5" />
      {/* the pattern itself */}
      <circle cx="157" cy="90" r="7" fill="none" stroke={ACCENT} strokeWidth="2" />
      <circle cx="157" cy="90" r="2.5" fill={ACCENT} />
      {[0, 60, 120, 180, 240, 300].map((a) => (
        <line
          key={a}
          x1={157 + 9 * Math.cos((a * Math.PI) / 180)}
          y1={90 + 9 * Math.sin((a * Math.PI) / 180)}
          x2={157 + 14 * Math.cos((a * Math.PI) / 180)}
          y2={90 + 14 * Math.sin((a * Math.PI) / 180)}
          stroke={ACCENT}
          strokeWidth="2"
          strokeLinecap="round"
        />
      ))}
      {/* leaves either side */}
      <path d="M56 96 q18-26 40-18 q-8 26-40 18 Z" fill={ACCENT} opacity="0.45" />
      <path d="M264 96 q-18-26-40-18 q8 26 40 18 Z" fill={ACCENT} opacity="0.45" />
    </Frame>
  );
}

function HaldiArt() {
  return (
    <Frame>
      <Bunting />
      {/* the bowl of turmeric */}
      <path d="M124 74 h72 a36 36 0 0 1 -72 0 Z" fill={PRIMARY} />
      <ellipse cx="160" cy="74" rx="36" ry="8" fill={ACCENT} />
      <ellipse cx="160" cy="72" rx="26" ry="5" fill={LIGHT} />
      {/* smeared fingerprints on the rim */}
      <circle cx="140" cy="70" r="3" fill={PRIMARY} opacity="0.35" />
      <circle cx="180" cy="70" r="3" fill={PRIMARY} opacity="0.35" />
      {/* marigold strings */}
      {[64, 84, 236, 256].map((x, i) => (
        <g key={x}>
          <line x1={x} y1="42" x2={x} y2={86 - (i % 2) * 10} stroke={ACCENT} strokeWidth="1.6" />
          {[52, 64, 76].map((y) => (
            <circle key={y} cx={x} cy={y - (i % 2) * 6} r="5.5" fill={ACCENT} opacity="0.8" />
          ))}
        </g>
      ))}
      <ellipse cx="160" cy="104" rx="60" ry="6" fill={ACCENT} opacity="0.35" />
    </Frame>
  );
}

function SangeetArt() {
  return (
    <Frame>
      <Bunting />
      {/* dhol */}
      <g transform="translate(160 78)">
        <path d="M-34 -18 h68 l-8 36 h-52 Z" fill={PRIMARY} />
        <ellipse cx="0" cy="-18" rx="34" ry="9" fill={ACCENT} />
        <ellipse cx="0" cy="-18" rx="24" ry="6" fill={LIGHT} />
        {[-24, -8, 8, 24].map((x) => (
          <line key={x} x1={x} y1="-14" x2={x - 4} y2="16" stroke={LIGHT} strokeWidth="2" opacity="0.7" />
        ))}
      </g>
      {/* dancers */}
      <Person x={74} y={92} s={1} fill={LINE} />
      <Person x={246} y={92} s={1} fill={LINE} />
      <path d="M60 76 q14-18 28-6" fill="none" stroke={ACCENT} strokeWidth="3" strokeLinecap="round" />
      <path d="M260 76 q-14-18-28-6" fill="none" stroke={ACCENT} strokeWidth="3" strokeLinecap="round" />
      {/* notes */}
      <g fill={ACCENT} opacity="0.75">
        <circle cx="112" cy="42" r="4" />
        <rect x="115" y="26" width="2.5" height="17" />
        <circle cx="206" cy="34" r="4" />
        <rect x="209" y="18" width="2.5" height="17" />
      </g>
      <ellipse cx="160" cy="108" rx="76" ry="6" fill={ACCENT} opacity="0.3" />
    </Frame>
  );
}

function WeddingArt() {
  return (
    <Frame>
      {/* the mandap */}
      <path d="M76 108 v-52 M244 108 v-52" stroke={PRIMARY} strokeWidth="5" strokeLinecap="round" />
      <path d="M62 56 q98-46 196 0" fill="none" stroke={ACCENT} strokeWidth="5" strokeLinecap="round" />
      {[92, 122, 152, 182, 212].map((x, i) => (
        <g key={x}>
          <line x1={x} y1={40 + Math.abs(i - 2) * 4} x2={x} y2={54 + Math.abs(i - 2) * 4} stroke={ACCENT} strokeWidth="1.6" />
          <circle cx={x} cy={58 + Math.abs(i - 2) * 4} r="4.5" fill={ACCENT} opacity="0.8" />
        </g>
      ))}
      {/* the couple, and the fire between them */}
      <Person x={132} y={98} s={1.1} />
      <Person x={188} y={98} s={1.1} fill={LINE} />
      <path d="M160 100 q-9-8-4-18 q3 6 7 4 q-4-10 4-16 q-2 12 8 16 q6 8-3 14 Z" fill={ACCENT} />
      <ellipse cx="160" cy="108" rx="66" ry="6" fill={ACCENT} opacity="0.3" />
    </Frame>
  );
}

function ReceptionArt() {
  return (
    <Frame>
      <Bunting opacity={0.4} />
      {/* the long table */}
      <rect x="52" y="82" width="216" height="8" rx="4" fill={PRIMARY} />
      <rect x="72" y="90" width="6" height="18" fill={PRIMARY} opacity="0.7" />
      <rect x="242" y="90" width="6" height="18" fill={PRIMARY} opacity="0.7" />
      {/* plates */}
      {[100, 160, 220].map((x) => (
        <g key={x}>
          <ellipse cx={x} cy="78" rx="18" ry="5" fill={SURFACE} stroke={ACCENT} strokeWidth="2" />
          <ellipse cx={x} cy="77" rx="9" ry="2.5" fill={ACCENT} opacity="0.5" />
        </g>
      ))}
      {/* diyas */}
      {[68, 252].map((x) => (
        <g key={x}>
          <path d={`M${x - 10} 74 h20 a10 10 0 0 1 -20 0 Z`} fill={PRIMARY} />
          <path d={`M${x} 70 q-5-6 0-13 q5 7 0 13 Z`} fill={ACCENT} />
        </g>
      ))}
      <Person x={130} y={62} s={0.85} fill={LINE} />
      <Person x={190} y={62} s={0.85} />
      <ellipse cx="160" cy="112" rx="88" ry="5" fill={ACCENT} opacity="0.28" />
    </Frame>
  );
}

function CelebrationArt() {
  return (
    <Frame>
      <Bunting />
      {/* a garlanded arch with the couple under it */}
      <path d="M84 108 q76-72 152 0" fill="none" stroke={ACCENT} strokeWidth="4" />
      <Person x={144} y={100} s={1.05} />
      <Person x={176} y={100} s={1.05} fill={LINE} />
      <path d="M160 60 l5 10 11 1.5 -8 7.5 2 11 -10-5.5 -10 5.5 2-11 -8-7.5 11-1.5 Z" fill={ACCENT} opacity="0.7" />
      <ellipse cx="160" cy="110" rx="70" ry="6" fill={ACCENT} opacity="0.3" />
    </Frame>
  );
}

// The hand-drawn banner for each ceremony. The three Bengali ceremonies
// without one of their own borrow the nearest: a blessing is a celebration,
// and both rice feasts are a meal.
const ART: Record<string, () => React.ReactElement> = {
  ashirbad: CelebrationArt,
  aiburobhat: ReceptionArt,
  mehendi: MehendiArt,
  "gaye-holud": HaldiArt,
  sangeet: SangeetArt,
  biye: WeddingArt,
  "bou-bhaat": ReceptionArt,
  reception: ReceptionArt,
  celebration: CelebrationArt,
};

// The painted scene for each ceremony, when it exists.
const SCENE: Record<string, ArtName> = {
  ashirbad: "scene-ashirbad",
  aiburobhat: "scene-aiburobhat",
  mehendi: "scene-mehendi",
  "gaye-holud": "scene-gaye-holud",
  sangeet: "scene-sangeet",
  biye: "scene-biye",
  "bou-bhaat": "scene-bou-bhaat",
  reception: "scene-reception",
  celebration: "scene-celebration",
};

// Slugs the deck has used for the same ceremonies under other names.
const ALIASES: Record<string, string> = {
  haldi: "gaye-holud",
  wedding: "biye",
};

// Slug first, then words in the event's name — so an event the family adds
// later ("Mehendi & Sangeet night", "Bou Bhaat dinner") still gets art rather
// than falling through to the generic banner. Order matters: Aiburobhat and
// Bou Bhaat are both "bhaat", and both are dinners.
const KEYWORDS: [RegExp, string][] = [
  [/ashirb[a]?d|aashirb[a]?d|ashirwad|blessing/, "ashirbad"],
  [/a+iburo/, "aiburobhat"],
  [/bou\s*-?\s*bh?aa?t/, "bou-bhaat"],
  [/mehe?ndi|mehandi|henna/, "mehendi"],
  [/haldi|holud|halud|turmeric|gaye/, "gaye-holud"],
  [/sangeet|music|dance|dj|night/, "sangeet"],
  [/reception|dinner|party/, "reception"],
  [/wedding|lagna|biye|bibaho|shubho|ceremony|vows|marriage/, "biye"],
];

export function artKeyFor(slug: string, name: string) {
  const s = (slug || "").toLowerCase();
  if (ART[s]) return s;
  if (ALIASES[s]) return ALIASES[s];
  const haystack = `${s} ${(name || "").toLowerCase()}`;
  for (const [re, key] of KEYWORDS) if (re.test(haystack)) return key;
  return "celebration";
}

export function taglineFor(slug: string, name: string) {
  const key = artKeyFor(slug, name);
  return EVENT_TAGLINE[key] || EVENT_TAGLINE.default;
}

export default function EventArt({
  slug,
  name,
  priority = false,
}: {
  slug: string;
  name: string;
  /** The first card's banner is the largest thing above the fold — fetch it first. */
  priority?: boolean;
}) {
  const key = artKeyFor(slug, name);
  const Art = ART[key] || CelebrationArt;
  return (
    <ArtImage
      name={SCENE[key] || "scene-celebration"}
      className="event-scene"
      sizes="(max-width: 760px) 100vw, 720px"
      priority={priority}
      fallback={<Art />}
    />
  );
}

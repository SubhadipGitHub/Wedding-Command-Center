// Builds the guest invitation's artwork from the family's master files.
//
//   npm run invite-art                    reads ../invite-art-originals
//   npm run invite-art -- <folder>        reads another folder
//   INVITE_ART_SRC=<folder> npm run invite-art
//
// The masters are large PNGs that live outside the repo (like the photo
// originals). This turns each one into the few small files the page actually
// needs, under public/invite/, and writes app/rsvp/[token]/artManifest.ts so
// the page knows which pieces exist. A piece that hasn't been painted yet is
// simply absent from the manifest: the page never asks for a file that isn't
// there, and that slot keeps its hand-drawn SVG.
//
// Four kinds, each handled differently — see scripts/invite-art/BRIEF.md for
// what to deliver for each:
//
//   scene    a painting on its own cream ground. Flattened onto cream, then
//            AVIF + WebP at a few widths for <picture>.
//   object   a painted thing on a transparent ground. Must have real alpha —
//            a checkerboard baked into the pixels is refused, because that is
//            the commonest way generated "transparent" art arrives broken.
//   mask     black line art on white. Turned into white-on-transparent, so the
//            page can fill it with a theme colour through CSS mask-image.
//   texture  a greyscale seamless tile, used as-is.
//
// Output names carry a hash of the master, so the files can be cached forever
// (see next.config.js) and a repainted piece still reaches every guest.
//
// sharp comes with Next, so there is nothing extra to install.

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

let sharp;
try {
  sharp = (await import("sharp")).default;
} catch {
  console.error("sharp isn't installed. Run `npm install` first (it comes with Next).");
  process.exit(1);
}

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.resolve(process.argv[2] || process.env.INVITE_ART_SRC || path.join(ROOT, "..", "invite-art-originals"));
const OUT = path.join(ROOT, "public", "invite");
const MANIFEST = path.join(ROOT, "app", "rsvp", "[token]", "artManifest.ts");

// Every piece the page has a slot for. `min` is the smallest master accepted
// (width × height); `widths` are the sizes written out. `css: true` pieces are
// only ever used as CSS backgrounds or masks, so they get WebP alone — CSS has
// no <picture> to fall back with.
const REGISTRY = {
  // ---- P1 ----
  "scene-gaye-holud": { kind: "scene", min: [1400, 600], widths: [640, 960, 1440] },
  "scene-biye": { kind: "scene", min: [1400, 600], widths: [640, 960, 1440] },
  "scene-bou-bhaat": { kind: "scene", min: [1400, 600], widths: [640, 960, 1440] },
  "scene-reception": { kind: "scene", min: [1400, 600], widths: [640, 960, 1440] },
  "scene-celebration": { kind: "scene", min: [1400, 600], widths: [640, 960, 1440] },
  "scene-kolkata-travel": { kind: "scene", min: [1600, 520], widths: [640, 960, 1440] },
  "vignette-family": { kind: "scene", min: [900, 500], widths: [320, 520] },
  "vignette-friends": { kind: "scene", min: [900, 500], widths: [320, 520] },
  "vignette-colleagues": { kind: "scene", min: [900, 500], widths: [320, 520] },
  "vignette-others": { kind: "scene", min: [900, 500], widths: [320, 520] },
  "obj-toran": { kind: "object", min: [1600, 200], widths: [1600], css: true },
  "obj-paan-left": { kind: "object", min: [500, 640], widths: [360, 560] },
  "obj-paan-right": { kind: "object", min: [500, 640], widths: [360, 560] },
  "obj-diya": { kind: "object", min: [300, 200], widths: [120, 200] },
  "mask-alpana-corner": { kind: "mask", min: [1000, 1000], widths: [600], css: true },
  "mask-alpana-mandala": { kind: "mask", min: [1000, 1000], widths: [800], css: true },
  "mask-shola-arch": { kind: "mask", min: [1200, 100], widths: [1600], css: true },
  "tex-pat-paper": { kind: "texture", min: [512, 512], widths: [512], css: true },
  // ---- P2 ----
  "scene-hero-shubho-drishti": { kind: "scene", min: [1100, 820], widths: [640, 960, 1440] },
  "scene-mehendi": { kind: "scene", min: [1400, 600], widths: [640, 960, 1440] },
  "scene-sangeet": { kind: "scene", min: [1400, 600], widths: [640, 960, 1440] },
  "scene-ashirbad": { kind: "scene", min: [1400, 600], widths: [640, 960, 1440] },
  "scene-thank-you": { kind: "scene", min: [900, 680], widths: [360, 600] },
  "obj-prajapati": { kind: "object", min: [600, 480], widths: [160, 280] },
  "obj-bridal-tray": { kind: "object", min: [800, 800], widths: [520], css: true },
  "obj-tattva-fish": { kind: "object", min: [700, 450], widths: [560], css: true },
  "obj-shankha-pola": { kind: "object", min: [400, 400], widths: [96] },
  "obj-kalighat-cat": { kind: "object", min: [700, 700], widths: [200, 360] },
  "mask-laal-paar": { kind: "mask", min: [1600, 60], widths: [1200], css: true },
  "mask-shola-rosette": { kind: "mask", min: [400, 400], widths: [240], css: true },
  // ---- P3 ----
  "scene-aiburobhat": { kind: "scene", min: [1400, 600], widths: [640, 960, 1440] },
  "obj-mishti": { kind: "object", min: [500, 400], widths: [120, 200] },
  "obj-topor": { kind: "object", min: [500, 640], widths: [240, 400] },
  "obj-mukut": { kind: "object", min: [500, 640], widths: [240, 400] },
  "mask-howrah-skyline": { kind: "mask", min: [2000, 300], widths: [2000], css: true },
  // ---- P4: the opening scroll's room ----
  "obj-prajapati-wing": { kind: "object", min: [400, 300], widths: [240], css: true },
  "obj-kola-gachh": { kind: "object", min: [400, 500], widths: [560], css: true },
  "obj-marigold": { kind: "object", min: [300, 300], widths: [96], css: true },
  "obj-groom": { kind: "object", min: [300, 500], widths: [360], css: true },
  "obj-bride": { kind: "object", min: [300, 500], widths: [360], css: true },
};

const CREAM = { r: 244, g: 230, b: 198 };
const EXTS = [".png", ".webp", ".jpg", ".jpeg"];

const problems = [];
const built = {};

function hash(buf) {
  return crypto.createHash("sha1").update(buf).digest("hex").slice(0, 8);
}

// A transparent object's corners are transparent. If all four are solid, the
// background was never removed — usually a grey-and-white checkerboard drawn
// into the pixels by a generator that only *pretends* to export transparency.
async function cornersOpaque(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h, channels: c } = info;
  const n = Math.max(4, Math.round(Math.min(w, h) * 0.02));
  let opaque = 0;
  let total = 0;
  for (const [x0, y0] of [
    [0, 0],
    [w - n, 0],
    [0, h - n],
    [w - n, h - n],
  ]) {
    for (let y = y0; y < y0 + n; y++) {
      for (let x = x0; x < x0 + n; x++) {
        total++;
        if (data[(y * w + x) * c + 3] > 240) opaque++;
      }
    }
  }
  return opaque / total > 0.9;
}

// Black line art on white → white on transparent: the darker the ink, the
// more opaque the mask. Anything near-white becomes fully clear, so a faintly
// grey paper background doesn't turn into a haze.
async function toMask(file) {
  const { data, info } = await sharp(file)
    .flatten({ background: "#ffffff" })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const alpha = Buffer.alloc(data.length);
  for (let i = 0; i < data.length; i++) {
    const ink = 255 - data[i];
    alpha[i] = ink < 18 ? 0 : Math.min(255, Math.round(ink * 1.15));
  }
  const white = Buffer.alloc(info.width * info.height * 3, 255);
  return sharp(white, { raw: { width: info.width, height: info.height, channels: 3 } })
    .joinChannel(alpha, { raw: { width: info.width, height: info.height, channels: 1 } })
    .png()
    .toBuffer();
}

function findMaster(name) {
  for (const ext of EXTS) {
    const p = path.join(SRC, name + ext);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

async function build(name, spec, file) {
  const meta = await sharp(file).metadata();
  const [minW, minH] = spec.min;
  if ((meta.width || 0) < minW || (meta.height || 0) < minH) {
    problems.push(`${name}: ${meta.width}×${meta.height} is too small — at least ${minW}×${minH}.`);
    return;
  }

  let input;
  if (spec.kind === "object") {
    if (!meta.hasAlpha) {
      problems.push(`${name}: needs a transparent background (this PNG has no alpha channel).`);
      return;
    }
    if (await cornersOpaque(file)) {
      problems.push(
        `${name}: the background isn't transparent — the corners are solid. If you can see a grey/white checkerboard, it was drawn into the image; remove the background and export again.`
      );
      return;
    }
    input = await sharp(file).toBuffer();
  } else if (spec.kind === "mask") {
    input = await toMask(file);
  } else if (spec.kind === "texture") {
    input = await sharp(file).greyscale().toBuffer();
  } else {
    input = await sharp(file).flatten({ background: CREAM }).toBuffer();
  }

  const id = hash(fs.readFileSync(file));
  const entry = { w: meta.width, h: meta.height, webp: [], avif: [] };
  // Never upscale: a master narrower than a listed width just stops there.
  const widths = [...new Set(spec.widths.map((w) => Math.min(w, meta.width)))];
  for (const w of widths) {
    const resized = sharp(input).resize({ width: w, withoutEnlargement: true });
    const base = `${name}-${w}.${id}`;
    const webpOpts =
      spec.kind === "mask" ? { quality: 88, alphaQuality: 100 } : spec.kind === "texture" ? { quality: 70 } : { quality: 80, alphaQuality: 90 };
    await resized.clone().webp(webpOpts).toFile(path.join(OUT, `${base}.webp`));
    entry.webp.push([w, `/invite/${base}.webp`]);
    if (!spec.css) {
      await resized.clone().avif({ quality: 52, effort: 5 }).toFile(path.join(OUT, `${base}.avif`));
      entry.avif.push([w, `/invite/${base}.avif`]);
    }
  }
  built[name] = entry;
}

async function main() {
  if (!fs.existsSync(SRC)) {
    console.log(`No masters folder at ${SRC} — writing an empty manifest. Every slot will use its SVG.`);
  }
  // The script owns public/invite/ outright: stale hashes from an earlier
  // painting are cleared rather than shipped forever.
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });

  if (fs.existsSync(SRC)) {
    const known = new Set(Object.keys(REGISTRY));
    for (const f of fs.readdirSync(SRC)) {
      const ext = path.extname(f).toLowerCase();
      if (!EXTS.includes(ext)) continue;
      const base = path.basename(f, path.extname(f));
      if (!known.has(base)) problems.push(`${f}: not a name the page knows — check the spelling against BRIEF.md.`);
    }
    for (const [name, spec] of Object.entries(REGISTRY)) {
      const file = findMaster(name);
      if (file) await build(name, spec, file);
    }
  }

  const names = Object.keys(REGISTRY);
  const body = `// Generated by scripts/build-invite-art.mjs — don't edit by hand; run \`npm run invite-art\`.
// Lists only the pieces of invitation art that have actually been painted.
// Anything missing here keeps its hand-drawn SVG on the page.

export type ArtName =
${names.map((n) => `  | ${JSON.stringify(n)}`).join("\n")};

export type ArtEntry = {
  /** The master's size, for the aspect ratio. */
  w: number;
  h: number;
  /** [width, url] pairs, narrowest first. */
  webp: [number, string][];
  avif: [number, string][];
};

export const ART_MANIFEST: Partial<Record<ArtName, ArtEntry>> = ${JSON.stringify(built, null, 2)};
`;
  fs.writeFileSync(MANIFEST, body);

  const count = Object.keys(built).length;
  const missing = names.filter((n) => !built[n]);
  console.log(`Built ${count} of ${names.length} pieces into public/invite/.`);
  if (missing.length) console.log(`Still to come (using their SVG for now): ${missing.join(", ")}`);
  if (problems.length) {
    console.error("\nNeeds fixing:\n" + problems.map((p) => "  • " + p).join("\n"));
    process.exit(1);
  }
}

await main();

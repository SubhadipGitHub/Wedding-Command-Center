// Turn public/icon.svg into the PNGs a home screen needs.
// ---------------------------------------------------------------------------
// Run with `node scripts/make-icons.mjs` after editing the mark. The outputs
// are committed, so nothing at build or deploy time depends on this script or
// on sharp being present — which matters, because sharp is only here as one of
// Next's own dependencies and is not something this project asked for.
//
// Three sizes, for three different jobs:
//
//   icon-192 / icon-512      `purpose: "any"`. Shown as-is, so the mark fills
//                            the square.
//   icon-maskable-512        `purpose: "maskable"`. Android crops this to
//                            whatever shape the launcher uses — a circle, a
//                            squircle, a rounded square — and only the middle
//                            80% is guaranteed to survive. So the artwork is
//                            scaled into that safe circle and the red is left
//                            to bleed off every edge.
//   apple-touch-icon         180px, what iOS reads. It applies its own mask,
//                            hence no rounded corners of ours.

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "public");

const source = await readFile(join(out, "icon.svg"), "utf8");

// Maskable: same drawing, shrunk about its own centre so the letter sits inside
// the safe circle, on a background that still reaches the edges. Done by
// wrapping the original in a <g transform> rather than by padding the raster,
// which would soften the edges.
const SAFE = 0.78;
const offset = (512 * (1 - SAFE)) / 2;
const maskable = source
  .replace(/<rect width="512" height="512"[^/]*\/>/, "")
  .replace(
    /(<svg[^>]*>)/,
    `$1<rect width="512" height="512" fill="#a81d2e"/><g transform="translate(${offset} ${offset}) scale(${SAFE})">`
  )
  .replace("</svg>", "</g></svg>");

const jobs = [
  ["icon-192.png", source, 192],
  ["icon-512.png", source, 512],
  ["icon-maskable-512.png", maskable, 512],
  ["apple-touch-icon.png", source, 180],
];

await mkdir(out, { recursive: true });

for (const [name, svg, size] of jobs) {
  // `density` is what librsvg rasterises at before sharp resizes: leaving it at
  // the default 72dpi renders the 512pt drawing into a 512px buffer and then
  // scales, which is fine going down and mush going up.
  const buf = await sharp(Buffer.from(svg), { density: 384 })
    .resize(size, size, { fit: "contain" })
    // Flattened onto the brand red rather than left transparent: a maskable
    // icon with holes in it shows the launcher's background through the mark.
    .flatten({ background: "#a81d2e" })
    .png({ compressionLevel: 9 })
    .toBuffer();
  await writeFile(join(out, name), buf);
  console.log(`${name.padEnd(24)} ${size}x${size}  ${(buf.length / 1024).toFixed(1)} kB`);
}

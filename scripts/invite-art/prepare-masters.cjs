// Turns the image generator's raw output into masters that
// scripts/build-invite-art.mjs accepts. Run it before `npm run invite-art`:
//
//   node scripts/invite-art/prepare-masters.cjs
//
// It reads ../invite-art-originals/raw/ and writes the masters into
// ../invite-art-originals/, both outside the repo like the masters always
// are. The crops below are for the October 2026 paintings; a repainted piece
// needs its crop checked.
//
// The generator can't do real transparency or pure line art, so each piece
// gets what it needs:
//   - scenes: any white margin round the painting turned to the page's cream
//   - objects: the paper flood-filled away from the edges (the bold Kalighat
//     outline stops the fill), cropped tight and padded to the slot's shape
//   - masks: flattened to clean black-on-white line art
//   - strips that repeat across the page: the strip followed by its mirror
//     image, which always tiles without a seam
// Pieces that came back as something else entirely are left out, so their
// slots keep the page's SVG.
const sharp = require("sharp");
const path = require("path");

const OUT = path.resolve(__dirname, "..", "..", "..", "invite-art-originals");
const RAW = path.join(OUT, "raw");
const CREAM = [244, 230, 198];

const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

// A raw piece as 3-channel RGB, the shape every step below works on.
async function load(name) {
  const { data, info } = await sharp(path.join(RAW, name + ".png")).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { d: data, w: info.width, h: info.height };
}

function crop(im, x, y, w, h, ch = 3) {
  const d = Buffer.alloc(w * h * ch);
  for (let j = 0; j < h; j++) im.d.copy(d, j * w * ch, ((y + j) * im.w + x) * ch, ((y + j) * im.w + x + w) * ch);
  return { d, w, h };
}

function flip(im, ch) {
  const d = Buffer.alloc(im.d.length);
  for (let y = 0; y < im.h; y++)
    for (let x = 0; x < im.w; x++)
      for (let c = 0; c < ch; c++) d[(y * im.w + x) * ch + c] = im.d[(y * im.w + (im.w - 1 - x)) * ch + c];
  return { d, w: im.w, h: im.h };
}

// The strip, then its mirror image: tiles seamlessly at both joins.
function mirrorTile(im, ch) {
  const f = flip(im, ch);
  const w = im.w * 2;
  const d = Buffer.alloc(w * im.h * ch);
  for (let y = 0; y < im.h; y++) {
    im.d.copy(d, y * w * ch, y * im.w * ch, (y + 1) * im.w * ch);
    f.d.copy(d, (y * w + im.w) * ch, y * im.w * ch, (y + 1) * im.w * ch);
  }
  return { d, w, h: im.h };
}

function borderMedian(im) {
  const vals = [[], [], []];
  const push = (x, y) => {
    for (let c = 0; c < 3; c++) vals[c].push(im.d[(y * im.w + x) * 3 + c]);
  };
  for (let x = 0; x < im.w; x += 3) (push(x, 2), push(x, im.h - 3));
  for (let y = 0; y < im.h; y += 3) (push(2, y), push(im.w - 3, y));
  return vals.map((v) => v.sort((a, b) => a - b)[v.length >> 1]);
}

const nearPaper = (paper, tol) => (r, g, b) =>
  Math.hypot(r - paper[0], g - paper[1], b - paper[2]) < tol || lum(r, g, b) > lum(...paper) + 4;

function neighbours(i, w, h) {
  const x = i % w;
  return [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i >= w ? i - w : -1, i < w * (h - 1) ? i + w : -1];
}

// Background = everything reachable from the edges (or from `seeds`) through
// pixels isBg accepts. `close` first thickens the outline by that many pixels
// so the fill can't slip through a hairline gap into a pale body, then lets
// the background grow back out to the real outline.
function flood(im, isBg, { close = 0, seeds = null, into = null } = {}) {
  const { d, w, h } = im;
  const N = w * h;
  const okPx = new Uint8Array(N);
  for (let i = 0; i < N; i++) okPx[i] = isBg(d[i * 3], d[i * 3 + 1], d[i * 3 + 2]) ? 1 : 0;
  let pass = okPx;
  for (let k = 0; k < close; k++) {
    const next = new Uint8Array(pass);
    for (let i = 0; i < N; i++) if (!pass[i]) for (const j of neighbours(i, w, h)) if (j >= 0) next[j] = 0;
    pass = next;
  }
  const bg = into || new Uint8Array(N);
  const stack = [];
  const seed = (i) => {
    if (!bg[i] && pass[i]) (bg[i] = 1), stack.push(i);
  };
  // Explicit seeds are background already; the fill spreads out from them.
  if (seeds) for (const i of seeds) (bg[i] = 1), stack.push(i);
  else {
    for (let x = 0; x < w; x++) (seed(x), seed((h - 1) * w + x));
    for (let y = 0; y < h; y++) (seed(y * w), seed(y * w + w - 1));
  }
  while (stack.length) for (const j of neighbours(stack.pop(), w, h)) if (j >= 0) seed(j);
  for (let k = 0; k < close; k++) {
    const grow = [];
    for (let i = 0; i < N; i++) if (!bg[i] && okPx[i] && neighbours(i, w, h).some((j) => j >= 0 && bg[j])) grow.push(i);
    for (const i of grow) bg[i] = 1;
  }
  return bg;
}

// Background pockets the edge fill can't reach — the paper inside a garland's
// swag — taken out too when they are big enough not to be a highlight.
function pockets(im, bg, isBg, minArea) {
  const { d, w, h } = im;
  const seen = new Uint8Array(w * h);
  for (let s = 0; s < w * h; s++) {
    if (bg[s] || seen[s] || !isBg(d[s * 3], d[s * 3 + 1], d[s * 3 + 2])) continue;
    const comp = [s];
    seen[s] = 1;
    for (let k = 0; k < comp.length; k++)
      for (const j of neighbours(comp[k], w, h))
        if (j >= 0 && !bg[j] && !seen[j] && isBg(d[j * 3], d[j * 3 + 1], d[j * 3 + 2])) (seen[j] = 1), comp.push(j);
    if (comp.length >= minArea) for (const i of comp) bg[i] = 1;
  }
  return bg;
}

// Drops specks of paper grain the fill went round: keeps only foreground
// pieces at least `frac` the size of the largest one.
function keepMain(im, bg, frac = 0.02) {
  const { w, h } = im;
  const label = new Int32Array(w * h).fill(-1);
  const sizes = [];
  for (let s = 0; s < w * h; s++) {
    if (bg[s] || label[s] >= 0) continue;
    const id = sizes.length;
    let n = 0;
    const stack = [s];
    label[s] = id;
    while (stack.length) {
      const i = stack.pop();
      n++;
      const x = i % w;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
        if (j < 0 || j >= w * h || bg[j] || label[j] >= 0) continue;
        label[j] = id;
        stack.push(j);
      }
    }
    sizes.push(n);
  }
  const max = Math.max(...sizes);
  for (let i = 0; i < w * h; i++) if (!bg[i] && sizes[label[i]] < max * frac) bg[i] = 1;
  return bg;
}

// RGB + background map → RGBA with a one-pixel feathered edge.
function cutout(im, bg) {
  const { d, w, h } = im;
  const out = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      let s = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          s += bg[yy * w + xx] ? 0 : 1;
          n++;
        }
      const a = bg[i] ? 0 : Math.round((255 * s) / n);
      out[i * 4] = d[i * 3];
      out[i * 4 + 1] = d[i * 3 + 1];
      out[i * 4 + 2] = d[i * 3 + 2];
      out[i * 4 + 3] = a;
    }
  return { d: out, w, h };
}

// Tight crop to the visible piece, then transparent padding out to an aspect
// ratio (w/h), anchored "center" or "bottom".
function fit(rgba, aspect, anchor = "center", pad = 6) {
  const { d, w, h } = rgba;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (d[(y * w + x) * 4 + 3] > 10) (x0 = Math.min(x0, x), x1 = Math.max(x1, x), y0 = Math.min(y0, y), y1 = Math.max(y1, y));
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1;
  let W = cw + 2 * pad, H = ch + 2 * pad;
  if (aspect) {
    if (W / H < aspect) W = Math.round(H * aspect);
    else H = Math.round(W / aspect);
  }
  const out = Buffer.alloc(W * H * 4);
  const ox = Math.round((W - cw) / 2);
  const oy = anchor === "bottom" ? H - ch - pad : Math.round((H - ch) / 2);
  for (let y = 0; y < ch; y++) d.copy(out, ((oy + y) * W + ox) * 4, ((y0 + y) * w + x0) * 4, ((y0 + y) * w + x1 + 1) * 4);
  return { d: out, w: W, h: H };
}

// Line art on uneven paper → clean black on white. The paper's own tone is
// estimated per 48px block (its bright end) and divided out, then levels
// push the paper to white and the ink to black. `fade` softens the last rows
// to white, for a crop that cuts through the drawing.
function lineArt(im, { lo = 70, hi = 215, fade = 0 } = {}) {
  const { d, w, h } = im;
  const g = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) g[i] = lum(d[i * 3], d[i * 3 + 1], d[i * 3 + 2]);
  const S = 48;
  const gw = Math.ceil(w / S), gh = Math.ceil(h / S);
  const grid = new Float32Array(gw * gh);
  for (let by = 0; by < gh; by++)
    for (let bx = 0; bx < gw; bx++) {
      const v = [];
      for (let y = by * S; y < Math.min(h, by * S + S); y++) for (let x = bx * S; x < Math.min(w, bx * S + S); x++) v.push(g[y * w + x]);
      v.sort((a, b) => a - b);
      grid[by * gw + bx] = Math.max(120, v[Math.floor(v.length * 0.9)]);
    }
  const at = (bx, by) => grid[Math.min(gh - 1, Math.max(0, by)) * gw + Math.min(gw - 1, Math.max(0, bx))];
  const out = Buffer.alloc(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const fx = x / S - 0.5, fy = y / S - 0.5;
      const bx = Math.floor(fx), by = Math.floor(fy), tx = fx - bx, ty = fy - by;
      const paper =
        at(bx, by) * (1 - tx) * (1 - ty) + at(bx + 1, by) * tx * (1 - ty) + at(bx, by + 1) * (1 - tx) * ty + at(bx + 1, by + 1) * tx * ty;
      let v = (g[y * w + x] / paper) * 255;
      v = Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
      if (fade && y > h - fade) v = 1 - (1 - v) * ((h - y) / fade);
      out[y * w + x] = Math.round(v * 255);
    }
  return { d: out, w, h };
}

const write = (name, im, channels) =>
  sharp(im.d, { raw: { width: im.w, height: im.h, channels } })
    .png({ compressionLevel: 9 })
    .toFile(path.join(OUT, name + ".png"))
    .then(() => console.log(`  ${name}.png  ${im.w}×${im.h}`));

const SCENES = [
  "scene-gaye-holud", "scene-biye", "scene-bou-bhaat", "scene-reception", "scene-celebration",
  "scene-kolkata-travel", "scene-hero-shubho-drishti", "scene-mehendi", "scene-sangeet",
  "scene-ashirbad", "scene-thank-you", "scene-aiburobhat",
  "vignette-family", "vignette-friends", "vignette-colleagues", "vignette-others",
];

async function main() {
  console.log("Scenes");
  for (const name of SCENES) {
    const im = await load(name);
    // A white margin outside the painting would show as a hard frame on the
    // cream page; the build flattens onto cream, so make it cream here.
    const bg = flood(im, (r, g, b) => Math.min(r, g, b) > 232);
    for (let i = 0; i < bg.length; i++) if (bg[i]) CREAM.forEach((v, c) => (im.d[i * 3 + c] = v));
    await write(name, im, 3);
  }

  console.log("Objects");
  {
    // Two leaves on cream panels over a fake checkerboard. The heart-shaped
    // one makes the pair: as painted for the left, mirrored for the right,
    // so they meet in the middle like the bride's two leaves.
    const im = await load("obj-paan");
    const half = crop(im, 0, 0, im.w >> 1, im.h);
    const leaf = fit(cutout(half, keepMain(half, flood(half, (r, g, b) => lum(r, g, b) > 150))), 70 / 92);
    await write("obj-paan-left", leaf, 4);
    await write("obj-paan-right", flip(leaf, 4), 4);
  }
  {
    // A row of five; the saffron one in the middle has its wick upright at
    // the centre, where the page's animated flame sits.
    const im = await load("obj-diya");
    const one = crop(im, 500, 280, 245, 295);
    const bg = keepMain(one, flood(one, nearPaper(borderMedian(one), 34)), 0.3);
    await write("obj-diya", fit(cutout(one, bg), 600 / 420, "bottom", 2), 4);
  }
  {
    const im = await load("obj-toran");
    const paper = nearPaper(borderMedian(im), 40);
    const bg = keepMain(im, pockets(im, flood(im, paper), paper, 2500), 0.002);
    // Half the strip is plenty before mirroring; keeps the tile a sane width.
    const strip = crop(cutout(im, bg), 0, 0, 1416, im.h, 4);
    await write("obj-toran", mirrorTile(strip, 4), 4);
  }
  {
    // On a blue wall over a cream floor. The paper is filled from the edges;
    // the wall and the floor's pink shadow go as whole regions of their own
    // colour — never through cream, so nothing runs into the cat's body.
    // What's left of the soft edge between wall and paper is a thin frame on
    // its own, which keepMain drops.
    const im = await load("obj-kalighat-cat");
    const paper = nearPaper(borderMedian(im), 40);
    const bg = flood(im, paper, { close: 2 });
    pockets(im, bg, (r, g, b) => b > r + 12, 20000);
    pockets(im, bg, (r, g, b) => r > g + 25 && b > g + 5 && lum(r, g, b) > 90, 4000);
    // Then a sweep out from all of that through anything paler than the
    // outline — the floor and the soft wall edge — with the outline's gaps
    // closed so it stops at the cat.
    const seeds = [];
    for (let i = 0; i < bg.length; i++) if (bg[i]) seeds.push(i);
    flood(im, (r, g, b) => lum(r, g, b) > 90 || b > r + 12, { close: 3, seeds, into: bg });
    keepMain(im, bg, 0.05);
    await write("obj-kalighat-cat", fit(cutout(im, bg), 1), 4);
  }
  {
    const im = await load("obj-tattva-fish");
    const bg = keepMain(im, flood(im, (r, g, b) => lum(r, g, b) > 120));
    await write("obj-tattva-fish", fit(cutout(im, bg), null), 4);
  }
  {
    // The butterfly sits on a painted scroll; crop to it first.
    const im = await load("obj-prajapati");
    const one = crop(im, 140, 150, 870, 630);
    const bg = keepMain(one, flood(one, (r, g, b) => lum(r, g, b) > 150, { close: 3 }), 0.01);
    await write("obj-prajapati", fit(cutout(one, bg), null), 4);
  }
  {
    // The kula tray on a table with its shadow: everything paler than the
    // tray's dark rim is swept away from the edges, the rim's gaps closed.
    const im = await load("obj-bridal-tray");
    // The alta bottle came with its name written on the label; the page has
    // no script on it, so the ink goes and the label is left blank cream.
    const [lx0, ly0, lx1, ly1] = [352, 452, 448, 492];
    const creams = [];
    for (let y = ly0; y < ly1; y++)
      for (let x = lx0; x < lx1; x++) {
        const i = (y * im.w + x) * 3;
        if (lum(im.d[i], im.d[i + 1], im.d[i + 2]) > 200) creams.push(i);
      }
    const cream = [0, 1, 2].map((c) => creams.map((i) => im.d[i + c]).sort((a, b) => a - b)[creams.length >> 1]);
    for (let y = ly0; y < ly1; y++)
      for (let x = lx0; x < lx1; x++) {
        const i = (y * im.w + x) * 3;
        const [r, g, b] = [im.d[i], im.d[i + 1], im.d[i + 2]];
        if (lum(r, g, b) < 190 && r - g < 45) cream.forEach((v, c) => (im.d[i + c] = v));
      }
    const bg = keepMain(im, flood(im, (r, g, b) => lum(r, g, b) > 95, { close: 3 }), 0.05);
    await write("obj-bridal-tray", fit(cutout(im, bg), 1), 4);
  }
  {
    // Rosogolla and sandesh on a plate, painted in a little framed room. The
    // page shows it 56px wide, so only the plate and what's on it are kept.
    const im = await load("obj-mishti");
    const one = crop(im, 100, 250, 940, 560);
    const bg = flood(one, (r, g, b) => b > r + 8 || lum(r, g, b) > 125, { close: 3 });
    // The room's frame lines and wall dots above the plate's right side.
    for (const [x0, y0, x1, y1] of [[580, 0, one.w, 35], [780, 0, one.w, 95]])
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) bg[y * one.w + x] = 1;
    await write("obj-mishti", fit(cutout(one, keepMain(one, bg, 0.05)), null), 4);
  }
  {
    // One wing, painted pointing up and right; mirrored, it is the left wing
    // of the Prajapati the opening scroll is sealed with. The page mirrors it
    // again for the right wing and beats the two about the body between them.
    const im = await load("obj-prajapati-wing");
    const bg = keepMain(im, flood(im, (r, g, b) => lum(r, g, b) > 175, { close: 2 }), 0.05);
    await write("obj-prajapati-wing", flip(fit(cutout(im, bg), null, "center", 2), 4), 4);
  }
  {
    // A mirror-image pair of banana plants in pots; the left one is kept, and
    // the page mirrors it for the other side of the scroll.
    const im = await load("obj-kola-gachh");
    const one = crop(im, 0, 0, im.w >> 1, im.h);
    const bg = keepMain(one, flood(one, nearPaper(borderMedian(one), 34), { close: 2 }), 0.05);
    await write("obj-kola-gachh", fit(cutout(one, bg), null, "bottom", 2), 4);
  }
  {
    const im = await load("obj-marigold");
    const bg = keepMain(im, flood(im, nearPaper(borderMedian(im), 34), { close: 2 }), 0.05);
    await write("obj-marigold", fit(cutout(im, bg), 1, "center", 2), 4);
  }
  {
    // The groom and the bride on two panels with a white gutter between. The
    // groom's white dhoti and panjabi are paler than the paper, so only
    // paper-coloured pixels count as background here — nothing brighter.
    const im = await load("obj-groom_obj-bride");
    const paper = borderMedian(crop(im, 0, 0, 120, im.h));
    const isPaper = (r, g, b) => Math.hypot(r - paper[0], g - paper[1], b - paper[2]) < 22 || Math.min(r, g, b) > 248;
    for (const [name, x0, x1] of [["obj-groom", 0, 694], ["obj-bride", 718, im.w]]) {
      const one = crop(im, x0, 0, x1 - x0, im.h);
      const bg = keepMain(one, flood(one, isPaper, { close: 3 }), 0.05);
      await write(name, fit(cutout(one, bg), null, "bottom", 2), 4);
    }
  }
  // obj-scroll-finial is left out: it came back as a front-facing disc with a
  // painted strip attached, which can't stand in for the rollers' side-on ends.
  {
    // Paper grain for the page background, made seamless: the image is
    // blended with itself rolled by half, using the rolled copy at the edges
    // (where it is continuous across the wrap) and the original in the middle.
    const im = await load("tex-pat-paper");
    const { w, h } = im;
    const g = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) g[i] = lum(im.d[i * 3], im.d[i * 3 + 1], im.d[i * 3 + 2]);
    const ramp = (t, n) => Math.min(1, Math.min(t, n - 1 - t) / (n / 4));
    const out = Buffer.alloc(w * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const k = ramp(x, w) * ramp(y, h);
        const rolled = g[((y + h / 2) % h) * w + ((x + w / 2) % w)];
        out[y * w + x] = Math.round(k * g[y * w + x] + (1 - k) * rolled);
      }
    await write("tex-pat-paper", { d: out, w, h }, 1);
  }

  console.log("Masks");
  {
    const im = await load("mask-howrah-skyline");
    await write("mask-howrah-skyline", lineArt(im), 1);
  }
  {
    // The temple-tooth edge and its rule from the first band — the page draws
    // this 8px tall, where the paisleys below would only be a smudge.
    const im = await load("mask-laal-paar");
    await write("mask-laal-paar", mirrorTile(lineArt(crop(im, 0, 14, im.w, 74)), 1), 1);
  }
  // mask-shola-arch is left out on purpose: the delivered canopy, cropped to
  // its lace band and stretched over the hero photo, read as a white smear
  // with a hard edge rather than lace. The hero and gallery show no crown
  // without it.
  for (const name of ["mask-alpana-corner", "mask-alpana-mandala"]) await write(name, lineArt(await load(name)), 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

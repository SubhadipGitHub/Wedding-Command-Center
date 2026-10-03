// Removes the generator's sparkle watermark: a white four-point star of
// uniform opacity, alpha-blended with its centre 120px in from the right and
// bottom edges of every image. Its shape was fitted from the plain-paper
// corners: a superellipse |x/29|^0.6 + |y/29|^0.6 <= 1, at a fixed opacity
// of 0.28 (every fit on plain paper landed at 0.27–0.29; fitting it per image
// fails over busy painting). The blend is undone exactly:
//   original = (seen − 255·a) / (1 − a).
const sharp = require("sharp");

const B = 72; // working box, centred on the star
const OFFSET = 120;
const R = 29;
const P = 0.6;

// Anti-aliased coverage of the star, sampled 4×4 per pixel.
function shape(ox = 0, oy = 0) {
  const m = new Float32Array(B * B);
  const ss = 4;
  for (let y = 0; y < B; y++)
    for (let x = 0; x < B; x++) {
      let n = 0;
      for (let j = 0; j < ss; j++)
        for (let i = 0; i < ss; i++) {
          const dx = Math.abs(x + (i + 0.5) / ss - B / 2 - ox) / R;
          const dy = Math.abs(y + (j + 0.5) / ss - B / 2 - oy) / R;
          if (dx ** P + dy ** P <= 1) n++;
        }
      m[y * B + x] = n / (ss * ss);
    }
  return m;
}

function unblend(d, w, cx, cy, m, A) {
  const out = new Float32Array(B * B * 3);
  const x0 = cx - B / 2, y0 = cy - B / 2;
  for (let y = 0; y < B; y++)
    for (let x = 0; x < B; x++) {
      const a = m[y * B + x] * A;
      const i = ((y0 + y) * w + (x0 + x)) * 3;
      for (let c = 0; c < 3; c++) out[(y * B + x) * 3 + c] = (d[i + c] - 255 * a) / (1 - a);
    }
  return out;
}

const A = 0.28;
const STAR = shape();

/** Takes raw RGB pixels and returns them with the star removed. */
function removeStar(d, w, h) {
  const cx = w - OFFSET, cy = h - OFFSET;
  const r = unblend(d, w, cx, cy, STAR, A);
  const out = Buffer.from(d);
  const x0 = cx - B / 2, y0 = cy - B / 2;
  for (let y = 0; y < B; y++)
    for (let x = 0; x < B; x++)
      for (let c = 0; c < 3; c++)
        out[((y0 + y) * w + x0 + x) * 3 + c] = Math.max(0, Math.min(255, Math.round(r[(y * B + x) * 3 + c])));
  return { out, A, ox: 0, oy: 0, cx, cy };
}

async function loadClean(file) {
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const fit = removeStar(data, info.width, info.height);
  return { d: fit.out, w: info.width, h: info.height, fit };
}

module.exports = { removeStar, loadClean, B };

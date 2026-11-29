// Turning a phone camera capture into something small enough to keep in a row.
//
// The driver's photo is stored as a `data:` URL on `drivers.photo_url` rather
// than in a bucket — see 20260917 for why — which only works if what goes in
// there is small. A modern phone hands back a 3-to-8 megabyte JPEG; this
// centre-crops it to a 320px square at moderate quality, which lands at
// twenty-odd kilobytes and is more than a 56px circle will ever need.
//
// Everything happens on the device. The full-size original is never uploaded,
// never leaves the phone, and is not what the family or the guest receives.

export const PHOTO_SIZE = 320;
export const PHOTO_QUALITY = 0.72;
/** The server's own cap, restated so the console can refuse before the round trip. */
export const PHOTO_MAX_CHARS = 200000;

/** Decode a picked file, whichever way this browser can. */
async function decode(file: File): Promise<{ width: number; height: number; source: CanvasImageSource; done: () => void }> {
  // createImageBitmap handles EXIF orientation for us where it exists, which
  // is the difference between a portrait selfie appearing upright and sideways.
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" } as any);
      return { width: bitmap.width, height: bitmap.height, source: bitmap, done: () => bitmap.close?.() };
    } catch {
      /* fall through to the <img> path */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("decode failed"));
      el.src = url;
    });
    return {
      width: img.naturalWidth,
      height: img.naturalHeight,
      source: img,
      done: () => URL.revokeObjectURL(url),
    };
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e;
  }
}

/**
 * A square JPEG `data:` URL, cropped from the middle of the picture.
 *
 * Throws with a sentence worth showing the driver — they are standing next to
 * a car and the only useful answer is "take it again".
 */
export async function fileToSquareDataUrl(
  file: File,
  size: number = PHOTO_SIZE,
  quality: number = PHOTO_QUALITY
): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("That file isn't a photo.");
  }

  const { width, height, source, done } = await decode(file);
  try {
    if (!width || !height) throw new Error("We couldn't read that photo.");
    const side = Math.min(width, height);
    const sx = (width - side) / 2;
    const sy = (height - side) / 2;

    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("We couldn't read that photo.");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source, sx, sy, side, side, 0, 0, size, size);

    const url = canvas.toDataURL("image/jpeg", quality);
    if (!url.startsWith("data:image/jpeg")) {
      throw new Error("We couldn't read that photo.");
    }
    if (url.length > PHOTO_MAX_CHARS) {
      // Only reachable with an absurd `size`; the server refuses it too, and a
      // clear message here beats a Postgres exception in the driver's face.
      throw new Error("That photo is too large. Please take it again.");
    }
    return url;
  } finally {
    done();
  }
}

/**
 * A receipt or quote photographed on a phone, made small enough to keep:
 * the long edge brought down to `maxEdge` and saved as a JPEG, which also
 * drops its EXIF (and the location a phone camera writes into it). If the
 * JPEG would come out no smaller, the original is kept. A GIF is returned as
 * it is, since re-encoding would lose its animation and it is rarely large.
 *
 * Returns the original file if the browser can't decode it, rather than
 * refusing: the upload is still worth having at full size.
 */
export async function downscaleImage(file: File, maxEdge = 1600, quality = 0.82): Promise<File> {
  if (!file.type.startsWith("image/") || file.type === "image/gif") return file;
  let decoded: Awaited<ReturnType<typeof decode>>;
  try {
    decoded = await decode(file);
  } catch {
    return file;
  }
  try {
    const scale = Math.min(1, maxEdge / Math.max(decoded.width, decoded.height, 1));
    const w = Math.max(1, Math.round(decoded.width * scale));
    const h = Math.max(1, Math.round(decoded.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(decoded.source, 0, 0, w, h);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (!blob || blob.size >= file.size) return file;
    const base = file.name.replace(/\.[^.]+$/, "") || "photo";
    return new File([blob], `${base}.jpg`, { type: "image/jpeg", lastModified: file.lastModified });
  } finally {
    decoded.done();
  }
}

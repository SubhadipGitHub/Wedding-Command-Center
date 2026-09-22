// Turning the links people actually paste into ones a browser can load.
//
// The invitation's hero, gallery and music are pasted links rather than
// uploads, and the link a family copies is almost never the file itself: it is
// the Drive or Dropbox *page* around the file, which an <img> or <audio> cannot
// use. This rewrites the two common share shapes into their direct forms, and
// says so plainly for the ones that cannot be rescued (a Google Photos album
// link is a web page of many photos, with no stable URL for any one of them).

export type MediaKind = "image" | "audio";

export type NormalisedMedia = {
  /** What to save. Empty when the input was empty. */
  url: string;
  /** Set when the link was rewritten, so the form can say what happened. */
  rewrote: boolean;
  /** A sentence worth showing under the field, or null when the link looks usable. */
  warning: string | null;
};

const DRIVE_FILE = /drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:[^#]*&)?id=)([\w-]{10,})/i;

export function normaliseMediaUrl(raw: string, kind: MediaKind): NormalisedMedia {
  const trimmed = raw.trim();
  if (!trimmed) return { url: "", rewrote: false, warning: null };

  let url = trimmed;
  if (/^http:\/\//i.test(url)) url = "https://" + url.slice(7);
  if (!/^https:\/\//i.test(url)) {
    return { url: trimmed, rewrote: false, warning: "Links must start with https://." };
  }

  if (/photos\.app\.goo\.gl|photos\.google\.com/i.test(url)) {
    return {
      url,
      rewrote: false,
      warning:
        "Google Photos share links open an album page, not a picture, so they won't show. Open the photo, right-click it and copy the image address instead.",
    };
  }

  const drive = url.match(DRIVE_FILE);
  if (drive) {
    const id = drive[1];
    // Images: Google's image CDN serves a publicly shared Drive file directly.
    // Audio has no equivalent; the download endpoint works for small files
    // shared with "anyone with the link", and is the best there is.
    const direct =
      kind === "image"
        ? `https://lh3.googleusercontent.com/d/${id}`
        : `https://drive.google.com/uc?export=download&id=${id}`;
    return {
      url: direct,
      rewrote: direct !== url,
      warning:
        kind === "audio"
          ? "Drive links only play if the file is shared with “Anyone with the link”, and large files may not play at all. A direct .mp3 link is more reliable."
          : "Converted from a Drive share link. The file must be shared with “Anyone with the link”.",
    };
  }

  if (/(^https:\/\/(www\.)?dropbox\.com)/i.test(url)) {
    const direct = url.replace(/([?&])dl=0\b/, "$1raw=1").replace(/([?&])dl=1\b/, "$1raw=1");
    const withRaw = /[?&]raw=1\b/.test(direct) ? direct : direct + (direct.includes("?") ? "&" : "?") + "raw=1";
    return { url: withRaw, rewrote: withRaw !== url, warning: null };
  }

  return { url, rewrote: false, warning: null };
}

/** True when the string is worth trying in an <img>/<audio> preview. */
export function looksLikeHttps(url: string | null | undefined): boolean {
  return !!url && /^https:\/\/\S+$/i.test(url.trim());
}

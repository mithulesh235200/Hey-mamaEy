// Watch Together — a shared YouTube player for one chat.
//
// The card is a plain text message with a marker header (the way polls and
// games are), so it syncs, previews and exports through the normal message
// pipeline with zero server changes. Playback itself syncs over a Supabase
// broadcast channel while both sides have the player open — nothing is
// persisted: whoever controls the player last owns the state, and anyone
// who touches play/pause/seek takes over.

/** Card header line: `🎬 **WATCH: <url>**` — readable in exports/search. */
const WATCH_HEADER_RE = /^🎬\s*\*\*WATCH:\s*(\S+)\s*\*\*$/;

/** A YouTube video id: exactly 11 URL-safe characters. */
const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;

/** Every link-looking substring, so a pasted URL can be found in free text. */
const URL_RE = /https?:\/\/[^\s<>"']+/g;

/** Trailing punctuation people type after a pasted link. */
function cleanUrl(raw: string): string {
  return raw.replace(/[).,;:!?'"]+$/, "");
}

/** `new URL` that gives up cleanly instead of throwing. */
function parseUrl(url: string): URL | null {
  try {
    return new URL(url);
  } catch {
    return null;
  }
}

/**
 * The 11-character video id behind a YouTube link, or null when the URL
 * isn't YouTube at all. Handles youtu.be, watch?v=, /shorts/, /embed/ and
 * /live/ forms on www, m and music hosts.
 */
export function youtubeIdFrom(raw: string): string | null {
  const url = cleanUrl(raw.trim());
  if (!/^https?:\/\//i.test(url)) return null;
  const parsed = parseUrl(url);
  if (!parsed) return null;
  const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
  if (
    host !== "youtu.be" &&
    host !== "youtube.com" &&
    host !== "m.youtube.com" &&
    host !== "music.youtube.com"
  ) {
    return null;
  }
  let candidate = "";
  if (host === "youtu.be") {
    candidate = parsed.pathname.split("/")[1] ?? "";
  } else if (parsed.pathname.startsWith("/watch")) {
    candidate = new URLSearchParams(parsed.search).get("v") ?? "";
  } else {
    const parts = parsed.pathname.split("/").filter(Boolean);
    const section = parts[0];
    if (section === "shorts" || section === "embed" || section === "live") {
      candidate = parts[1] ?? "";
    }
  }
  return YOUTUBE_ID_RE.test(candidate) ? candidate : null;
}

/**
 * The first YouTube link inside a free-text message, returned exactly as
 * the user typed it (so it can be spliced back out of the composer).
 */
export function findWatchUrl(text: string): string | null {
  const matches = text.match(URL_RE);
  if (!matches) return null;
  for (const match of matches) {
    if (youtubeIdFrom(match)) return match;
  }
  return null;
}

/** The text of a fresh watch-together card. */
export function watchCardText(url: string): string {
  return `🎬 **WATCH: ${cleanUrl(url.trim())}**`;
}

/** Parses a watch card header, or null when the text isn't one. */
export function readWatch(
  text: string | null | undefined,
): { videoId: string; url: string } | null {
  if (!text) return null;
  const match = text.match(WATCH_HEADER_RE);
  const raw = match?.[1];
  if (!raw) return null;
  const videoId = youtubeIdFrom(raw);
  if (!videoId) return null;
  return { videoId, url: cleanUrl(raw) };
}

/** True for a watch card — used to keep cards out of edit paths. */
export function isWatchCard(text: string | null | undefined): boolean {
  return readWatch(text) !== null;
}

/** Chat-list preview: cards read as a friendly label, never the marker. */
export function watchPreviewLabel(text: string | null | undefined): string | null {
  return readWatch(text) ? "🎬 Watch together" : null;
}

/** YouTube's own thumbnail for the card — no API key, no server call. */
export function watchThumb(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

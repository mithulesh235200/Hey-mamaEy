/**
 * Server function that turns a URL into a small preview (title, description,
 * image, site name) by fetching the page HERE — the visitor's browser never
 * contacts the linked site, and cross-origin CORS never gets in the way.
 *
 * Deliberately dependency-free: a few regexes over the first ~400 kB of
 * HTML, a hard 6s timeout, http(s) only, and redirects followed by fetch.
 */
import { createServerFn } from "@tanstack/react-start";

export type LinkPreview = {
  url: string;
  title: string | null;
  description: string | null;
  image: string | null;
  site: string | null;
};

/** Stop reading the page after this much markup — enough for any <head>. */
const MAX_BYTES = 400_000;
const TIMEOUT_MS = 6_000;
const MAX_TITLE = 200;
const MAX_DESCRIPTION = 300;

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

/** `attr="value"` / `attr='value'` / `attr=value` from a tag, any case. */
function attrValue(tag: string, name: string): string | null {
  const match = tag.match(
    new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, "i"),
  );
  if (!match) return null;
  return match[1] ?? match[2] ?? match[3] ?? null;
}

/** Content of `<meta property|name="key" content="...">` (either attr order). */
function metaContent(html: string, key: string): string | null {
  const tagRe = /<meta\b[^>]*>/gi;
  let tag: RegExpExecArray | null;
  while ((tag = tagRe.exec(html)) !== null) {
    const which = attrValue(tag[0], "property") ?? attrValue(tag[0], "name");
    if (which && which.toLowerCase() === key.toLowerCase()) {
      const content = attrValue(tag[0], "content");
      if (content) return content;
    }
  }
  return null;
}

function decodeEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_all, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_all, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&nbsp;/gi, " ")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&amp;/gi, "&");
}

/** Strip tags, decode entities, collapse whitespace, cap the length. */
function cleanText(value: string | null, cap: number): string | null {
  if (!value) return null;
  const text = decodeEntities(value.replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return null;
  return text.length > cap ? `${text.slice(0, cap - 1)}…` : text;
}

/** Read at most MAX_BYTES of the body (a page can be many MB). */
async function readCapped(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let html = "";
  try {
    while (html.length < MAX_BYTES) {
      const { done, value } = await reader.read();
      if (done) break;
      html += decoder.decode(value, { stream: true });
    }
  } finally {
    void reader.cancel().catch(() => undefined);
  }
  return html;
}

function absoluteUrl(candidate: string, base: URL): string | null {
  try {
    const resolved = new URL(candidate, base);
    if (resolved.protocol !== "http:" && resolved.protocol !== "https:") return null;
    return resolved.toString();
  } catch {
    return null;
  }
}

async function buildPreview(rawUrl: string): Promise<LinkPreview | null> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(parsed.toString(), {
      signal: controller.signal,
      redirect: "follow",
      headers: {
        accept: "text/html,application/xhtml+xml",
        "user-agent": BROWSER_UA,
      },
    });
    if (!response.ok) return null;
    const type = response.headers.get("content-type") ?? "";
    if (type && !type.includes("html")) return null;

    const html = await readCapped(response);
    if (!html) return null;

    const title =
      cleanText(metaContent(html, "og:title"), MAX_TITLE) ??
      cleanText(metaContent(html, "twitter:title"), MAX_TITLE) ??
      cleanText(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? null, MAX_TITLE);

    const description =
      cleanText(metaContent(html, "og:description"), MAX_DESCRIPTION) ??
      cleanText(metaContent(html, "twitter:description"), MAX_DESCRIPTION) ??
      cleanText(metaContent(html, "description"), MAX_DESCRIPTION);

    const rawImage = metaContent(html, "og:image") ?? metaContent(html, "twitter:image");
    const image = rawImage ? absoluteUrl(rawImage, parsed) : null;

    const site =
      cleanText(metaContent(html, "og:site_name"), 60) ?? parsed.hostname.replace(/^www\./, "");

    // Nothing to show → treat as "no preview" instead of an empty card.
    if (!title && !description && !image) return null;

    return { url: parsed.toString(), title, description, image, site };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export const fetchLinkPreviewFn = createServerFn({ method: "POST" })
  .validator((input: { url: string }) => ({
    url: String(input?.url ?? "")
      .trim()
      .slice(0, 2048),
  }))
  .handler(async ({ data }) => buildPreview(data.url));

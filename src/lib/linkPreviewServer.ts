/**
 * Server function that turns a URL into a small preview (title, description,
 * image, site name) by fetching the page HERE — the visitor's browser never
 * contacts the linked site, and cross-origin CORS never gets in the way.
 *
 * Deliberately dependency-free: a few regexes over the first ~400 kB of
 * HTML, a hard per-attempt timeout, http(s) only, and redirects followed
 * by fetch. On top of that (see lib/resilience): a TTL CACHE (repeat links
 * never re-hit the network), RATE LIMITS per host and globally (this proxy
 * can never be used to hammer a site), RETRY with exponential backoff for
 * transport blips, and a per-host CIRCUIT BREAKER (a host that keeps
 * failing gets 30 s of quiet).
 *
 * SSRF guard (gap: link-preview hardening): the URL is checked before ANY
 * request goes out — hostname rules first (no DNS, no rate token), then a
 * DNS lookup where EVERY resolved address must be public — and redirects
 * are followed by hand so each hop is re-checked. A public page that 302s
 * to http://169.254.169.254/ (cloud metadata) or http://intranet/ gets no
 * fetch at all. If DNS can't be verified, we fail closed.
 */
import { createServerFn } from "@tanstack/react-start";
import { CircuitBreaker, withRetry } from "./resilience";

export type LinkPreview = {
  url: string;
  title: string | null;
  description: string | null;
  image: string | null;
  site: string | null;
};

/** Stop reading the page after this much markup — enough for any <head>. */
const MAX_BYTES = 400_000;
/** Per ATTEMPT (one retry with backoff may follow). */
const TIMEOUT_MS = 5_000;
const RETRY_BACKOFF_MS = 400;
/** Redirect hops we follow by hand — every one re-runs the SSRF check. */
const MAX_REDIRECTS = 3;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const MAX_TITLE = 200;
const MAX_DESCRIPTION = 300;

/* ---------- cache ---------- */
/** A preview rarely changes — 10 min. Failures retry sooner: 2 min. */
const POSITIVE_TTL_MS = 10 * 60_000;
const NEGATIVE_TTL_MS = 2 * 60_000;
const CACHE_CAP = 300;

/* ---------- rate limits ---------- */
const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT_PER_HOST = 12; // fetches per host per minute
const RATE_LIMIT_GLOBAL = 90; // fetches per minute across all hosts
const RATE_TRACK_CAP = 500; // bounded host bookkeeping

/* ---------- circuit breaker ---------- */
const BREAKER_THRESHOLD = 3; // consecutive hard failures per host
const BREAKER_RESET_MS = 30_000;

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

/* ---------- SSRF guard ---------- */

/** Loopback, private, link-local (cloud metadata!), CGNAT, multicast, ULA. */
function isPrivateIp(raw: string): boolean {
  const ip = raw.replace(/^\[|\]$/g, "").toLowerCase();
  // IPv4 embedded in IPv6 (mapped / compatible / NAT64) → judge the IPv4.
  const embedded = ip.match(/(\d{1,3}(?:\.\d{1,3}){3})$/)?.[1];
  if (embedded && (ip.startsWith("::ffff:") || ip.startsWith("::") || ip.startsWith("64:ff9b:"))) {
    return isPrivateIp(embedded);
  }
  const v4 = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const a = Number(v4[1]);
    const b = Number(v4[2]);
    if (a === 0 || a === 10 || a === 127) return true; // this-net / private / loopback
    if (a === 169 && b === 254) return true; // link-local + cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // private
    if (a === 192 && b === 168) return true; // private
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast + reserved
    return false;
  }
  if (ip === "::" || ip === "::1") return true; // IPv6 unspecified + loopback
  if (/^f[cd]/.test(ip)) return true; // fc00::/7 unique local
  if (/^fe[89ab]/.test(ip)) return true; // fe80::/10 link-local
  if (/^ff/.test(ip)) return true; // multicast
  return false;
}

/** Names that are never a public website — checked WITHOUT any DNS lookup. */
function isBlockedHostname(host: string): boolean {
  const h = host.toLowerCase().replace(/\.$/, "");
  if (!h) return true;
  if (h === "localhost" || h.endsWith(".localhost")) return true;
  if (h.endsWith(".local") || h.endsWith(".internal") || h.endsWith(".lan") || h.endsWith(".home"))
    return true;
  if (!h.includes(".") && !h.includes(":")) return true; // single-label intranet name
  if (isPrivateIp(h)) return true; // literal private/loopback IP in the URL
  return false;
}

/**
 * Resolve the hostname and require EVERY address to be public (a name with
 * one public and one private A-record can still land us inside the network).
 * Fails closed: if DNS can't be checked, the URL is refused.
 */
async function resolvesPublic(url: URL): Promise<boolean> {
  try {
    // Built at runtime + @vite-ignore so the browser bundle never tries to
    // inline node:dns (this path only ever runs inside the server function).
    const specifier = ["node", "dns/promises"].join("/");
    const dns = (await import(/* @vite-ignore */ specifier)) as typeof import("node:dns/promises");
    const host = url.hostname.replace(/^\[|\]$/g, "");
    const found = await dns.lookup(host, { all: true });
    if (found.length === 0) return false;
    return found.every((entry) => !isPrivateIp(entry.address));
  } catch {
    return false;
  }
}

/* ---------- state: cache, rate windows, breakers ---------- */

type CacheEntry = { at: number; value: LinkPreview | null };
/** URL → last result. Hits live 10 min, misses 2 min. */
const cache = new Map<string, CacheEntry>();

function cacheGet(url: string): CacheEntry | null {
  const hit = cache.get(url);
  if (!hit) return null;
  const ttl = hit.value ? POSITIVE_TTL_MS : NEGATIVE_TTL_MS;
  if (Date.now() - hit.at > ttl) {
    cache.delete(url);
    return null;
  }
  return hit;
}

function cacheSet(url: string, value: LinkPreview | null): void {
  if (cache.size >= CACHE_CAP) {
    // Map iteration follows insertion order → oldest entry goes first.
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(url, { at: Date.now(), value });
}

const hostRate = new Map<string, { start: number; count: number }>();
let globalRate = { start: 0, count: 0 };

/** One token per fetch — per host AND globally — refilled every minute. */
function allowFetch(hostname: string): boolean {
  const now = Date.now();
  if (now - globalRate.start >= RATE_WINDOW_MS) globalRate = { start: now, count: 0 };
  if (globalRate.count >= RATE_LIMIT_GLOBAL) return false;
  let window = hostRate.get(hostname);
  if (!window || now - window.start >= RATE_WINDOW_MS) {
    if (hostRate.size >= RATE_TRACK_CAP) hostRate.clear(); // pathological churn
    window = { start: now, count: 0 };
    hostRate.set(hostname, window);
  }
  if (window.count >= RATE_LIMIT_PER_HOST) return false;
  window.count += 1;
  globalRate.count += 1;
  return true;
}

const hostBreakers = new Map<string, CircuitBreaker>();

function breakerFor(hostname: string): CircuitBreaker {
  let breaker = hostBreakers.get(hostname);
  if (!breaker) {
    if (hostBreakers.size >= RATE_TRACK_CAP) hostBreakers.clear();
    breaker = new CircuitBreaker(BREAKER_THRESHOLD, BREAKER_RESET_MS);
    hostBreakers.set(hostname, breaker);
  }
  return breaker;
}

/**
 * Fetch with redirects followed BY HAND: every hop re-runs the SSRF check,
 * because a public page is free to 302 to http://169.254.169.254/ or an
 * internal host. Returns null when a hop is refused (or the cap is hit);
 * transport errors still THROW so the retry/backoff path can run.
 */
async function fetchGuarded(start: URL, signal: AbortSignal): Promise<Response | null> {
  let current = start;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (isBlockedHostname(current.hostname)) return null;
    if (!(await resolvesPublic(current))) return null;
    const response = await fetch(current.toString(), {
      signal,
      redirect: "manual",
      headers: {
        accept: "text/html,application/xhtml+xml",
        "user-agent": BROWSER_UA,
      },
    });
    if (!REDIRECT_STATUSES.has(response.status)) return response;
    const location = response.headers.get("location");
    void response.body?.cancel().catch(() => undefined);
    if (!location) return null;
    try {
      current = new URL(location, current);
    } catch {
      return null;
    }
  }
  return null;
}

/** Fetch + parse ONE attempt. Network trouble THROWS (retryable); a server
 * that answers — even with an error page — resolves normally. */
async function fetchAndParse(parsed: URL): Promise<LinkPreview | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetchGuarded(parsed, controller.signal);
    if (!response || !response.ok) return null;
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
  } finally {
    clearTimeout(timer);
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
  // SSRF guard, part 1: names that are never a public website — no DNS
  // lookup, no rate token burned (localhost, *.local, intranet names,
  // literal private/loopback IPs).
  if (isBlockedHostname(parsed.hostname)) return null;
  const url = parsed.toString();

  // 1) Cache — a repeat link never re-hits the network (misses included).
  //    The entry was produced by a validated fetch and lives ≤ 10 min.
  const cached = cacheGet(url);
  if (cached) return cached.value;

  // 2) Rate limit — this proxy can never be used to hammer a site.
  if (!allowFetch(parsed.hostname)) return null;

  // 3) SSRF guard, part 2: resolve the name — EVERY address must be public
  //    (and refuse outright when DNS can't be checked). Costs one token so
  //    the resolver can't be spammed faster than the limits allow.
  if (!(await resolvesPublic(parsed))) return null;

  // 4) Fetch: one retry with backoff, all under the host's circuit breaker
  //    (3 consecutive hard failures → 30 s of quiet, no requests at all).
  try {
    const value = await breakerFor(parsed.hostname).run(() =>
      withRetry(() => fetchAndParse(parsed), { retries: 1, baseMs: RETRY_BACKOFF_MS }),
    );
    cacheSet(url, value);
    return value;
  } catch {
    // Still unreachable after the retry (or the breaker is open): remember
    // the miss briefly instead of hammering a dead host.
    cacheSet(url, null);
    return null;
  }
}

export const fetchLinkPreviewFn = createServerFn({ method: "POST" })
  .validator((input: { url: string }) => ({
    url: String(input?.url ?? "")
      .trim()
      .slice(0, 2048),
  }))
  .handler(async ({ data }) => buildPreview(data.url));

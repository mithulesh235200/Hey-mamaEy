/**
 * Client side of link previews: a tiny local cache so a link that appears
 * in twenty messages (or survives a reload) is only ever fetched once.
 *
 * Failures are remembered too, for a shorter time, so a dead link doesn't
 * retry on every render.
 */
import { fetchLinkPreviewFn, type LinkPreview } from "./linkPreviewServer";

export type { LinkPreview };

const CACHE_KEY = "heymamaey.linkPreviews.v1";
const OK_TTL_MS = 7 * 24 * 60 * 60 * 1000; // a week
const FAIL_TTL_MS = 24 * 60 * 60 * 1000; // a day
const MAX_ENTRIES = 150;

/** `p: null` = we tried and the page had nothing (or was unreachable). */
type Entry = { at: number; p: LinkPreview | null };
type CacheShape = Record<string, Entry>;

let memory: CacheShape | null = null;
const inflight = new Map<string, Promise<LinkPreview | null>>();

function loadCache(): CacheShape {
  if (memory) return memory;
  const loaded: CacheShape = {};
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      for (const [url, entry] of Object.entries(parsed as Record<string, unknown>)) {
        if (!entry || typeof entry !== "object") continue;
        const { at, p } = entry as { at?: unknown; p?: unknown };
        if (typeof at !== "number") continue;
        loaded[url] = { at, p: (p && typeof p === "object" ? p : null) as LinkPreview | null };
      }
    }
  } catch {
    /* corrupt or blocked storage → start fresh */
  }
  memory = loaded;
  return loaded;
}

function persist(cache: CacheShape) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {
    /* quota exceeded — memory copy still works for this session */
  }
}

function prune(cache: CacheShape): CacheShape {
  const entries = Object.entries(cache);
  if (entries.length <= MAX_ENTRIES) return cache;
  entries.sort((a, b) => b[1].at - a[1].at);
  return Object.fromEntries(entries.slice(0, MAX_ENTRIES));
}

function fresh(entry: Entry | undefined): entry is Entry {
  if (!entry) return false;
  const ttl = entry.p ? OK_TTL_MS : FAIL_TTL_MS;
  return Date.now() - entry.at < ttl;
}

/**
 * Synchronous cache lookup for instant rendering:
 * - a preview → show it now,
 * - a remembered failure → give up silently,
 * - nothing → the caller should fetch.
 */
export function peekLinkPreview(url: string): LinkPreview | null | undefined {
  if (typeof window === "undefined") return undefined;
  const entry = loadCache()[url];
  if (!fresh(entry)) return undefined;
  return entry.p;
}

/** Fetch (or recall) the preview for a URL. Never rejects. */
export function fetchLinkPreview(url: string): Promise<LinkPreview | null> {
  const hit = peekLinkPreview(url);
  if (hit !== undefined) return Promise.resolve(hit);

  const running = inflight.get(url);
  if (running) return running;

  const task = fetchLinkPreviewFn({ data: { url } })
    .then((preview) => {
      const cache = loadCache();
      cache[url] = { at: Date.now(), p: preview };
      persist(prune(cache));
      return preview;
    })
    .catch(() => null)
    .finally(() => {
      inflight.delete(url);
    });

  inflight.set(url, task);
  return task;
}

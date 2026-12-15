/**
 * Server function that translates chat text through a free public machine
 * translation endpoint (the same engine Google Translate uses). It runs
 * HERE so the browser never talks to that endpoint directly, and a long
 * message never travels through the client as a URL.
 *
 * Hardened with lib/resilience: a hard per-attempt timeout, one retry with
 * backoff for transport blips, a circuit breaker (an upstream that keeps
 * failing gets 30 s of quiet instead of being hammered), a global rate
 * limit, and a long-TTL cache — the same text in the same language is
 * fetched once, then served from memory forever.
 */
import { createServerFn } from "@tanstack/react-start";
import { CircuitBreaker, withRetry } from "./resilience";

export type Translation = {
  /** Translated text. */
  text: string;
  /** Detected source language code ("fr", "hi", …) — "auto" when unknown. */
  source: string;
};

/** Per ATTEMPT (one retry with backoff may follow). */
const TIMEOUT_MS = 6_000;
const RETRY_BACKOFF_MS = 400;
/** URL safety: longer messages are translated up to this many chars. */
const MAX_CHARS = 1500;

/* ---------- rate limit ---------- */
const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT = 45; // translations per minute across all callers

/* ---------- cache ---------- */
const POSITIVE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // a translation never changes
const NEGATIVE_TTL_MS = 5 * 60_000; // a failure shouldn't stick for long
const CACHE_CAP = 500;

/* ---------- circuit breaker ---------- */
const BREAKER_THRESHOLD = 4; // consecutive hard failures upstream
const BREAKER_RESET_MS = 30_000;

/* ---------- state ---------- */

type CacheEntry = { at: number; value: Translation | null };
/** `${target}\0${text}` → last result. */
const cache = new Map<string, CacheEntry>();

function cacheGet(key: string): CacheEntry | null {
  const hit = cache.get(key);
  if (!hit) return null;
  const ttl = hit.value ? POSITIVE_TTL_MS : NEGATIVE_TTL_MS;
  if (Date.now() - hit.at > ttl) {
    cache.delete(key);
    return null;
  }
  return hit;
}

function cacheSet(key: string, value: Translation | null): void {
  if (cache.size >= CACHE_CAP) {
    // Map iteration follows insertion order → oldest entry goes first.
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, { at: Date.now(), value });
}

let rate = { start: 0, count: 0 };

/** One token per translation — refilled every minute. */
function allowTranslate(): boolean {
  const now = Date.now();
  if (now - rate.start >= RATE_WINDOW_MS) rate = { start: now, count: 0 };
  if (rate.count >= RATE_LIMIT) return false;
  rate.count += 1;
  return true;
}

const breaker = new CircuitBreaker(BREAKER_THRESHOLD, BREAKER_RESET_MS);

/* ---------- upstream ---------- */

/** The endpoint answers `[[["Hola","Hello"],…],null,"es"]` — parse defensively. */
function parseUpstream(data: unknown): Translation | null {
  if (!Array.isArray(data)) return null;
  const segments = data[0];
  if (!Array.isArray(segments)) return null;
  let text = "";
  for (const segment of segments) {
    if (Array.isArray(segment) && typeof segment[0] === "string") text += segment[0];
  }
  if (!text) return null;
  const source = typeof data[2] === "string" && data[2] ? data[2] : "auto";
  return { text, source };
}

/** ONE attempt. Network trouble THROWS (retryable); an answered upstream —
 * even with an error status — resolves (null = "no translation"). */
async function attempt(text: string, target: string): Promise<Translation | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const url = new URL("https://translate.googleapis.com/translate_a/single");
    url.searchParams.set("client", "gtx");
    url.searchParams.set("sl", "auto");
    url.searchParams.set("tl", target);
    url.searchParams.set("dt", "t");
    url.searchParams.set("q", text);
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { accept: "application/json" },
    });
    if (!response.ok) {
      // 5xx / 429 are transient → throw so the retry and the breaker see
      // them; any other status means the endpoint refused THIS request.
      if (response.status >= 500 || response.status === 429) {
        throw new Error(`upstream ${response.status}`);
      }
      return null;
    }
    return parseUpstream(await response.json());
  } finally {
    clearTimeout(timer);
  }
}

async function translate(text: string, target: string): Promise<Translation | null> {
  const key = `${target}\u0000${text}`;

  // 1) Cache — the same text + language never re-hits the network.
  const cached = cacheGet(key);
  if (cached) return cached.value;

  // 2) Rate limit — this proxy can never be used to hammer the endpoint.
  if (!allowTranslate()) return null;

  // 3) Fetch: one retry with backoff, all under the circuit breaker
  //    (4 consecutive failures → 30 s of quiet, no requests at all).
  try {
    const value = await breaker.run(() =>
      withRetry(() => attempt(text, target), { retries: 1, baseMs: RETRY_BACKOFF_MS }),
    );
    cacheSet(key, value);
    return value;
  } catch {
    // Still unreachable after the retry (or the breaker is open): remember
    // the miss briefly instead of hammering a dead upstream.
    cacheSet(key, null);
    return null;
  }
}

export const translateTextFn = createServerFn({ method: "POST" })
  .validator((input: { text: string; target: string }) => ({
    text: String(input?.text ?? "")
      .trim()
      .slice(0, MAX_CHARS),
    target: String(input?.target ?? "")
      .trim()
      .toLowerCase()
      .slice(0, 8),
  }))
  .handler(async ({ data }) => {
    if (!data.text || !/^[a-z]{2,8}(?:-[a-z]{2,8})?$/.test(data.target)) return null;
    return translate(data.text, data.target);
  });

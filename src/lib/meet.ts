// Meet someone — multi-interest + language stranger pairing (v2).
//
// Server side (20270101000000_meet_interests_lang.sql): meet_join pairs me
// with the first person whose interest list OVERLAPS mine (ranked by how
// many they share, then by wait time), restricted to a compatible language
// ('' on either side means "any"). 'random' is the wildcard interest — it
// matches any list. A 30-minute sticky record hands the same room back on
// every later poll, so a crashed tab never loses its match, and it carries
// BOTH sides' interest lists so the "you both like" badge survives a
// reload. p_avoid is my device-local blocklist + people I skipped this
// session — it rides along with my waiting row so BOTH sides' match
// queries skip a pair (the blocklist itself never leaves this device).
import { supabase } from "@/integrations/supabase/client";
import type { SpaceRow } from "./heymama";
import {
  CircuitBreaker,
  CircuitOpenError,
  isNetworkError,
  withRetry,
  withTimeout,
} from "./resilience";

export type MeetTopicId =
  | "music"
  | "games"
  | "movies"
  | "anime"
  | "cricket"
  | "coding"
  | "travel"
  | "food"
  | "pets"
  | "study"
  | "memes"
  | "random";

export const MEET_TOPICS: { id: MeetTopicId; emoji: string; label: string }[] = [
  { id: "music", emoji: "🎵", label: "Music" },
  { id: "games", emoji: "🎮", label: "Games" },
  { id: "movies", emoji: "🎬", label: "Movies" },
  { id: "anime", emoji: "🌸", label: "Anime" },
  { id: "cricket", emoji: "🏏", label: "Cricket" },
  { id: "coding", emoji: "💻", label: "Coding" },
  { id: "travel", emoji: "✈️", label: "Travel" },
  { id: "food", emoji: "🍜", label: "Food" },
  { id: "pets", emoji: "🐾", label: "Pets" },
  { id: "study", emoji: "📚", label: "Study" },
  { id: "memes", emoji: "😂", label: "Memes" },
  { id: "random", emoji: "🎲", label: "Anything" },
];

/** '' = no preference. The three languages the app ships today. */
export type MeetLangId = "" | "en" | "hi" | "ta";

export const MEET_LANGS: { id: MeetLangId; label: string }[] = [
  { id: "", label: "Any language" },
  { id: "en", label: "English" },
  { id: "hi", label: "हिन्दी" },
  { id: "ta", label: "தமிழ்" },
];

type MeetResult =
  | { status: "waiting"; waiting: number }
  | {
      status: "matched";
      other: string;
      space: SpaceRow;
      /** My interest list at match time (for the badge). */
      mine: string;
      /** Theirs — from their side of the sticky pair. */
      theirs: string;
    }
  | { status: "busy" }
  | { status: "offline" }
  | { status: "error"; message: string };

const BLOCK_KEY = "heymamaey.metablock.v1";
/** Skipped this session only — a reload forgets them (the blocklist stays). */
const sessionSkips = new Set<string>();

function readBlocklist(): string[] {
  try {
    const raw = window.localStorage.getItem(BLOCK_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id): id is string => typeof id === "string" && id.length > 0);
  } catch {
    return [];
  }
}

/** Block after a match: persistent, survives reloads. */
export function meetBlock(identity: string) {
  try {
    const id = identity.trim().toUpperCase();
    if (!id) return;
    const list = readBlocklist();
    if (!list.includes(id)) {
      window.localStorage.setItem(BLOCK_KEY, JSON.stringify([...list, id]));
    }
  } catch {
    /* storage blocked — the session skip below still holds */
  }
}

/** Skip (not block): don't rematch them until the app restarts. */
export function meetSkipForSession(identity: string) {
  const id = identity.trim().toUpperCase();
  if (id) sessionSkips.add(id);
}

/** Identity wipe: a fresh identity starts with nobody blocked. */
export function clearMeetBlocklist() {
  try {
    window.localStorage.removeItem(BLOCK_KEY);
  } catch {
    /* ignore */
  }
  sessionSkips.clear();
}

function avoidParam(): string {
  const all = new Set([...readBlocklist(), ...sessionSkips]);
  return [...all].join(",");
}

/**
 * Resilience for the Meet endpoints (see lib/resilience): every call is
 * bounded by a timeout, a dropped request is retried once with backoff, and
 * after 4 consecutive failures the circuit OPENS — calls then fail fast with
 * no network traffic for 15 s, then one probe tries again. A struggling
 * backend is never hammered by the 2.5 s poll loop.
 */
const meetBreaker = new CircuitBreaker(4, 15_000);
const RPC_TIMEOUT_MS = 5_000;

// ── Interest helpers (pure — unit-tested in meet.test.ts) ──────────────

/** "music,games" → ["music","games"] (trimmed, de-duped, no empties). */
export function splitInterests(raw: string): string[] {
  const out: string[] = [];
  for (const part of raw.split(",")) {
    const tag = part.trim();
    if (tag && !out.includes(tag)) out.push(tag);
  }
  return out;
}

/** Tags both sides picked — the basis of the match badge. */
export function sharedInterests(mine: string, theirs: string): string[] {
  const other = new Set(splitInterests(theirs));
  return splitInterests(mine).filter((tag) => other.has(tag));
}

/** Emoji + label for a tag; unknown/custom tags show capitalised as-is. */
export function interestLabel(tag: string): string {
  const known = MEET_TOPICS.find((t) => t.id === tag);
  if (known) return `${known.emoji} ${known.label}`;
  const clean = tag.trim();
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

/**
 * The "why you matched" line on the match card — the icebreaker before the
 * icebreakers. Shared real tags first; wildcards get an honest line; the
 * impossible zero-overlap case (server guarantees one) falls through to a
 * friendly generic.
 */
export function matchBadge(mine: string, theirs: string): string {
  const shared = sharedInterests(mine, theirs).filter((tag) => tag !== "random");
  if (shared.length > 0) {
    return `You both like ${shared.slice(0, 2).map(interestLabel).join(" + ")}`;
  }
  const mineTags = splitInterests(mine);
  const theirTags = splitInterests(theirs);
  const mineRandom = mineTags.includes("random");
  const theirRandom = theirTags.includes("random");
  if (mineRandom && theirRandom) return "Both of you are open to anything 🎲";
  if (theirRandom) {
    return `They're up for anything 🎲 — you're here for ${interestLabel(mineTags[0] ?? "random")}`;
  }
  if (mineRandom) return `They're here for ${interestLabel(theirTags[0] ?? "random")}`;
  return "You're here for something good — say hi!";
}

// ── Icebreakers (pure — unit-tested) ───────────────────────────────────

const ICEBREAKERS: Record<string, string[]> = {
  music: [
    "What's been on repeat lately?",
    "Album of the year so far?",
    "One concert you'd travel anywhere for?",
  ],
  games: [
    "What are you playing lately?",
    "Co-op or competitive?",
    "Last game that broke your heart?",
  ],
  movies: [
    "Best movie you've seen this year?",
    "Guilty-pleasure rewatch?",
    "Series you binged in a week?",
  ],
  anime: [
    "Watching anything right now?",
    "First anime that got you hooked?",
    "Anime or manga person?",
  ],
  cricket: ["Who do you root for?", "Best match you've ever watched?", "Bat first or chase?"],
  coding: [
    "What are you building?",
    "Language you'd never give up?",
    "Tabs or spaces — settle it?",
  ],
  travel: ["Next trip on your list?", "Place that exceeded the hype?", "Window seat or aisle?"],
  food: ["Last thing you cooked?", "Hot take: pineapple on pizza?", "Comfort food on a rough day?"],
  pets: [
    "Got pets? Tell me everything",
    "Cat person or dog person?",
    "Weirdest thing your pet does?",
  ],
  study: ["What are you studying?", "How do you actually focus?", "Exam survival tip?"],
  memes: ["Send your best meme format", "Account you scroll at 2am?", "Dank or wholesome?"],
  random: [
    "What's on your mind today?",
    "How's your day going so far?",
    "Tell me something fun about yourself",
  ],
};

/**
 * Three one-tap openers, biased towards whatever we share: two from the
 * first tag, one from the next, then random fill. Deterministic (same
 * inputs → same prompts) so both sides — and the tests — can rely on it.
 */
export function pickIcebreakers(interests: string[]): string[] {
  const out: string[] = [];
  const addFrom = (tag: string, max: number) => {
    let added = 0;
    for (const prompt of ICEBREAKERS[tag] ?? []) {
      if (added >= max || out.length >= 3) break;
      if (!out.includes(prompt)) {
        out.push(prompt);
        added++;
      }
    }
  };
  let quota = 2;
  for (const tag of splitInterests(interests.join(","))) {
    addFrom(tag, quota);
    quota = 1;
  }
  addFrom("random", 3);
  return out.slice(0, 3);
}

// ── Wait history → honest ETA (pure median + guarded storage) ──────────

const WAIT_KEY = "heymamaey.metawait.v1";
const WAIT_CAP = 20;

/** Median of the samples; null below 3 (too few to be honest about). */
export function medianWaitMs(samples: number[]): number | null {
  const sane = samples.filter((n) => Number.isFinite(n) && n >= 0);
  if (sane.length < 3) return null;
  const sorted = [...sane].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? null;
}

/** Remember how long this search took (1 s–10 min; storage failures sink). */
export function recordMeetWait(ms: number): void {
  try {
    if (typeof window === "undefined") return;
    if (!Number.isFinite(ms) || ms < 1000 || ms > 600_000) return;
    const raw = window.localStorage.getItem(WAIT_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    const list = Array.isArray(parsed)
      ? parsed.filter((n): n is number => typeof n === "number" && Number.isFinite(n))
      : [];
    list.push(ms);
    window.localStorage.setItem(WAIT_KEY, JSON.stringify(list.slice(-WAIT_CAP)));
  } catch {
    /* storage blocked — the waiting screen simply shows no ETA */
  }
}

/** Typical wait from my own history, or null until I have a real sample. */
export function typicalWaitMs(): number | null {
  try {
    if (typeof window === "undefined") return null;
    const raw = window.localStorage.getItem(WAIT_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (!Array.isArray(parsed)) return null;
    return medianWaitMs(
      parsed.filter((n): n is number => typeof n === "number" && Number.isFinite(n)),
    );
  } catch {
    return null;
  }
}

// ── RPCs ───────────────────────────────────────────────────────────────

/**
 * One poll: refresh my heartbeat and either get paired (the SAME room as
 * last time, for 30 minutes) or learn how many could match me. Never throws.
 */
export async function meetJoin(interests: string, lang: MeetLangId = ""): Promise<MeetResult> {
  try {
    const hm = await import("./heymama");
    const me = hm.store.get().userId;
    if (!me) return { status: "error", message: "No identity yet" };
    const data = await meetBreaker.run(() =>
      withRetry(
        () =>
          withTimeout(async () => {
            const { data: rpcData, error } = await supabase.rpc("meet_join", {
              p_me: me,
              p_topic: interests,
              p_avoid: avoidParam(),
              p_lang: lang,
            });
            if (error) throw error; // PostgrestError — the server ANSWERED
            return rpcData;
          }, RPC_TIMEOUT_MS),
        { retries: 1, baseMs: 500 },
      ),
    );
    const payload = (Array.isArray(data) ? data[0] : data) as {
      status?: string;
      waiting?: number;
      other?: string;
      space?: SpaceRow;
      mine?: string;
      theirs?: string;
    } | null;
    if (!payload) return { status: "error", message: "Empty response" };
    if (payload.status === "matched" && payload.other && payload.space) {
      return {
        status: "matched",
        other: payload.other,
        space: payload.space,
        mine: payload.mine || interests,
        theirs: payload.theirs ?? "",
      };
    }
    if (payload.status === "waiting") {
      return {
        status: "waiting",
        waiting: typeof payload.waiting === "number" ? payload.waiting : 1,
      };
    }
    if (payload.status === "busy") return { status: "busy" };
    return { status: "error", message: "Unexpected response" };
  } catch (err) {
    // Transport trouble (or an open circuit) is NOT a server rejection:
    // report "offline" so the dialog keeps waiting instead of dying on a
    // single network blip.
    if (err instanceof CircuitOpenError || isNetworkError(err)) {
      return { status: "offline" };
    }
    const message = err instanceof Error ? err.message : "Network error";
    // A missing RPC means the v2 migration has not been applied yet — say
    // so plainly instead of echoing a PostgREST function signature.
    if (message.includes("meet_join")) {
      return {
        status: "error",
        message: "Meeting isn't ready yet — the latest database migration still needs applying.",
      };
    }
    return { status: "error", message };
  }
}

/**
 * Waiting count per interest tag for the picker ("🎵 Music · 3"). Purely
 * cosmetic, so it stays outside the join circuit breaker and never throws —
 * on any trouble the picker just shows no counts.
 */
export async function meetPoolCounts(): Promise<Record<string, number>> {
  try {
    const payload = await withTimeout(async () => {
      const { data, error } = await supabase.rpc("meet_pool_counts");
      if (error) throw error;
      return data;
    }, RPC_TIMEOUT_MS);
    const parsed = (Array.isArray(payload) ? payload[0] : payload) as Record<
      string,
      unknown
    > | null;
    if (!parsed || typeof parsed !== "object") return {};
    const out: Record<string, number> = {};
    for (const [tag, value] of Object.entries(parsed)) {
      if (typeof value === "number" && Number.isFinite(value) && value > 0) out[tag] = value;
    }
    return out;
  } catch {
    return {};
  }
}

/** Stop waiting — called when the dialog closes mid-search. Never throws. */
export async function meetLeave(): Promise<void> {
  try {
    const hm = await import("./heymama");
    const me = hm.store.get().userId;
    if (!me) return;
    await meetBreaker.run(() =>
      withTimeout(async () => {
        const { error } = await supabase.rpc("meet_leave", { p_me: me });
        if (error) throw error;
      }, 4_000),
    );
  } catch {
    /* the 24 h housekeeping reaps the row anyway */
  }
}

/** Forget the sticky pairing on BOTH sides (skip / block / report). */
export async function meetSkipPair(other: string): Promise<void> {
  try {
    const hm = await import("./heymama");
    const me = hm.store.get().userId;
    if (!me || !other) return;
    await meetBreaker.run(() =>
      withTimeout(async () => {
        const { error } = await supabase.rpc("meet_skip", { p_me: me, p_other: other });
        if (error) throw error;
      }, 4_000),
    );
  } catch {
    /* best-effort: the 30-minute expiry forgets it anyway */
  }
}

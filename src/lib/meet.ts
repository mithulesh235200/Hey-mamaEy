// Meet someone — topic-based stranger pairing (the cold-start fix).
//
// Server side (20261214000000_meet_queue.sql): meet_join pairs me with the
// first person waiting for the same topic, records mutual consent and opens
// THE shared room; a 30-minute sticky record hands the same room back on
// every later poll, so a crashed tab never loses its match. p_avoid is my
// device-local blocklist + people I skipped this session — it rides along
// with my waiting row so BOTH sides' match queries skip a pair (the
// blocklist itself never leaves this device).
import { supabase } from "@/integrations/supabase/client";
import type { SpaceRow } from "./heymama";
import {
  CircuitBreaker,
  CircuitOpenError,
  isNetworkError,
  withRetry,
  withTimeout,
} from "./resilience";

export type MeetTopicId = "music" | "games" | "movies" | "random";

export const MEET_TOPICS: { id: MeetTopicId; emoji: string; label: string }[] = [
  { id: "music", emoji: "🎵", label: "Music" },
  { id: "games", emoji: "🎮", label: "Games" },
  { id: "movies", emoji: "🎬", label: "Movies" },
  { id: "random", emoji: "🎲", label: "Random" },
];

export type MeetResult =
  | { status: "waiting"; waiting: number }
  | { status: "matched"; other: string; space: SpaceRow }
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

/** Identities I never want to be matched with again (device-local). */
export function loadMeetBlocklist(): string[] {
  return readBlocklist();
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

/**
 * One poll: refresh my heartbeat and either get paired (the SAME room as
 * last time, for 30 minutes) or learn how many are waiting. Never throws.
 */
export async function meetJoin(topic: MeetTopicId): Promise<MeetResult> {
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
              p_topic: topic,
              p_avoid: avoidParam(),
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
    } | null;
    if (!payload) return { status: "error", message: "Empty response" };
    if (payload.status === "matched" && payload.other && payload.space) {
      return { status: "matched", other: payload.other, space: payload.space };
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
    return { status: "error", message: err instanceof Error ? err.message : "Network error" };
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

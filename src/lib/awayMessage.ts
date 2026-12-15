// Away message — the app answers for you while you're busy.
//
// One message, written once; while it's on, every NEW message from a person
// gets exactly ONE automatic reply from you (per person, per away session).
// It is a normal message in the room — both sides see it, no tricks.
// Device-local only: no server state, no database.
//
// Semantics kept deliberately boring:
//   * at most ONE reply per identity until the session ends (recorded
//     BEFORE the send, so a failed send never becomes a retry loop);
//   * never replies to itself, to system markers (poll votes, game moves,
//     call-log rows, contact cards, fun commands…) or to structured cards;
//   * only ever reacts to messages that ARRIVE while away is on — history
//     never triggers a reply;
//   * works while the app is open somewhere (a website cannot answer when
//     every tab is closed).
import { useSyncExternalStore } from "react";
import type { Message } from "./heymama";
import { POLL_VOTE_PREFIX } from "./polls";
import { GAME_JOIN_PREFIX, GAME_MOVE_PREFIX } from "./games";
import { isWordControl } from "./wordBattle";
import { DRAWGUESS_PREFIX } from "./drawGuess";
import { FUN_PREFIX } from "./funCommands";
import { CALL_LOG_PREFIX } from "./callLog";
import { CONTACT_CARD_PREFIX } from "./contactCards";
import { getSelfSpaceId } from "./selfSpace";

export type AwayState = {
  enabled: boolean;
  /** The exact text sent as the reply. */
  text: string;
  /** Epoch ms when the session auto-stops; null = until turned off. */
  until: number | null;
  /** Identity codes already replied to in THIS session (one each). */
  replied: string[];
};

export type AwayStatus = "off" | "on" | "expired";

const KEY = "heymamaey.awayMessage.v1";
const MAX_REPLIED = 200;
const DEFAULT_TEXT = "I'm away right now — I'll reply later.";

/** Structured cards (poll/game/watch/draw) are actions, not conversation. */
const CARD_MARKERS = ["📊 **POLL:", "🎮 **GAME:", "🎬 **WATCH:", "🎨 **DRAW", "🔤 **WORD"];

let state: AwayState = load();
const listeners = new Set<() => void>();

function load(): AwayState {
  if (typeof window === "undefined")
    return { enabled: false, text: DEFAULT_TEXT, until: null, replied: [] };
  try {
    const raw = window.localStorage.getItem(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === "object") {
      const p = parsed as Partial<AwayState>;
      return {
        enabled: Boolean(p.enabled),
        text: typeof p.text === "string" && p.text.trim() ? p.text : DEFAULT_TEXT,
        until: typeof p.until === "number" && Number.isFinite(p.until) ? p.until : null,
        replied: Array.isArray(p.replied)
          ? p.replied.filter((id): id is string => typeof id === "string").slice(0, MAX_REPLIED)
          : [],
      };
    }
  } catch {
    /* storage blocked — defaults below */
  }
  return { enabled: false, text: DEFAULT_TEXT, until: null, replied: [] };
}

function persist() {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* storage blocked — this session still auto-replies */
  }
}

function emit() {
  for (const l of listeners) l();
}

function set(next: Partial<AwayState>) {
  state = { ...state, ...next };
  persist();
  emit();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function getAwayMessage(): AwayState {
  return state;
}

export function useAwayMessage(): AwayState {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => state,
  );
}

export function awayStatus(now = Date.now()): AwayStatus {
  if (!state.enabled) return "off";
  if (state.until !== null && now >= state.until) return "expired";
  return "on";
}

export function awayActive(now = Date.now()): boolean {
  return awayStatus(now) === "on";
}

/** "until you turn it off" / "until 6:04 PM" — for the Settings row. */
export function awayUntilLabel(): string {
  if (state.until === null) return "until you turn it off";
  return `until ${new Date(state.until).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;
}

/** Next 18:00 local time (today, or tomorrow if it has already passed). */
export function next6pm(now = Date.now()): number {
  const d = new Date(now);
  d.setHours(18, 0, 0, 0);
  if (d.getTime() <= now) d.setDate(d.getDate() + 1);
  return d.getTime();
}

/** Turn the session ON — a fresh session replies to nobody yet. */
export function turnAwayOn(text: string, until: number | null) {
  set({ enabled: true, text: text.trim() || DEFAULT_TEXT, until, replied: [] });
}

export function turnAwayOff() {
  set({ enabled: false, until: null, replied: [] });
}

/** Change only the auto-stop time — the session (and its replies) continue. */
export function rescheduleAway(until: number | null) {
  set({ until });
}

/** Keep the draft text in sync as the user types (used live when on). */
export function updateAwayText(text: string) {
  set({ text });
}

/** Identity wipe: a fresh identity starts with no away session. */
export function clearAwayMessage() {
  state = { enabled: false, text: DEFAULT_TEXT, until: null, replied: [] };
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
  emit();
}

/* ---------- the reply decision ---------- */

/**
 * The reply to send for an incoming message — or null (not now). Re-reads
 * storage first: another tab may have turned away off or already replied
 * to this person, and disk is the shared source of truth.
 */
export function awayReplyFor(authorId: string, now = Date.now()): string | null {
  const s = load();
  state = s;
  if (!s.enabled) return null;
  if (s.until !== null && now >= s.until) return null;
  if (!authorId || s.replied.includes(authorId)) return null;
  const text = s.text.trim();
  return text || null;
}

/** Remember the reply — at most one per identity per session. */
export function markAwayReplied(authorId: string) {
  const s = load();
  if (!authorId || s.replied.includes(authorId)) {
    state = s;
    return;
  }
  state = { ...s, replied: [...s.replied, authorId].slice(-MAX_REPLIED) };
  persist();
  emit();
}

/* ---------- the global arrival watcher ---------- */

/** Real conversation only: markers and cards never get an auto-reply. */
function isRealChatMessage(text?: string): boolean {
  if (!text) return true; // media with no caption is still a real message
  if (text.startsWith("__enc1__.")) return true; // encrypted text is real
  if (
    text.startsWith(POLL_VOTE_PREFIX) ||
    text.startsWith(GAME_JOIN_PREFIX) ||
    text.startsWith(GAME_MOVE_PREFIX) ||
    isWordControl(text) ||
    text.startsWith(DRAWGUESS_PREFIX) ||
    text.startsWith(FUN_PREFIX) ||
    text.startsWith(CALL_LOG_PREFIX) ||
    text.startsWith(CONTACT_CARD_PREFIX)
  ) {
    return false;
  }
  return !CARD_MARKERS.some((marker) => text.startsWith(marker));
}

let detachWatcher: (() => void) | null = null;

/**
 * Attach the global arrival watcher once (called from hydrate). It only
 * ever reacts to messages that appear AFTER it attached — history never
 * triggers a reply — and sends at most one reply per identity.
 */
export function ensureAwayWatcher() {
  if (detachWatcher || typeof window === "undefined") return;
  void import("./heymama")
    .then((hm) => {
      if (detachWatcher) return;
      const store = hm.store;
      let known = new Set<string>(store.get().messages.map((m) => m.id));
      let sending = false;
      let pending: Message[] = [];

      const drain = async () => {
        if (sending) return;
        sending = true;
        try {
          // Loop until caught up: messages that arrive WHILE a reply is
          // going out land in `pending` and are picked up here, never
          // dropped.
          while (pending.length > 0) {
            const batch = pending;
            pending = [];
            for (const m of batch) {
              if (!isRealChatMessage(m.text)) continue;
              // Note to self never talks back to itself.
              if (m.spaceId === getSelfSpaceId()) continue;
              const reply = awayReplyFor(m.authorId);
              if (reply === null) continue;
              // Record FIRST: at most one reply per person, even if the
              // send fails (locked room, offline) — failure must not loop.
              markAwayReplied(m.authorId);
              try {
                await hm.sendMessage({ spaceId: m.spaceId, kind: "text", text: reply });
              } catch {
                /* locked / read-only / offline — at-most-once stands */
              }
            }
          }
        } finally {
          sending = false;
        }
      };

      const onChange = () => {
        const snapshot = store.get();
        const fresh = snapshot.messages.filter(
          (m) => !known.has(m.id) && m.authorId !== snapshot.userId,
        );
        for (const m of snapshot.messages) known.add(m.id);
        if (known.size > 2000) known = new Set(snapshot.messages.map((m) => m.id));
        if (fresh.length > 0) {
          pending.push(...fresh);
          void drain();
        }
      };

      detachWatcher = store.subscribe(onChange);
      // Seed after subscribing so nothing between read and subscribe slips
      // through as "new" — and nothing historical ever replies.
      known = new Set(store.get().messages.map((m) => m.id));
    })
    .catch(() => {
      /* never attached — away mode simply stays quiet */
    });
}

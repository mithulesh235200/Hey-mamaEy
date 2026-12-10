/**
 * Per-chat notification sounds: pick a tone for one chat, and incoming
 * messages there play it instead of the default receive chime.
 *
 * Local-only (localStorage), keyed by space code like mutes, and wiped
 * with the identity. Tones are synthesized live with WebAudio — no audio
 * files to ship, fetch, or block on autoplay.
 */

import { useEffect, useState } from "react";

export type ChatTone = "default" | "chime" | "pop" | "bell" | "pulse" | "knock";

/** Picker entries in menu order — labels double as the preview button text. */
export const CHAT_TONES: ReadonlyArray<{ id: ChatTone; label: string }> = [
  { id: "default", label: "🔔 Default" },
  { id: "chime", label: "🎵 Chime" },
  { id: "pop", label: "💥 Pop" },
  { id: "bell", label: "🛎️ Bell" },
  { id: "pulse", label: "💓 Pulse" },
  { id: "knock", label: "🥁 Knock" },
];

const KEY = "heymamaey.chatTones.v1";
const EVENT = "heymamaey:chat-tones-updated";

type ToneMap = Record<string, ChatTone>;

function isTone(value: unknown): value is ChatTone {
  return (
    value === "default" ||
    value === "chime" ||
    value === "pop" ||
    value === "bell" ||
    value === "pulse" ||
    value === "knock"
  );
}

function readMap(): ToneMap {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: ToneMap = {};
    for (const [code, tone] of Object.entries(parsed as Record<string, unknown>)) {
      if (isTone(tone) && tone !== "default") out[code] = tone;
    }
    return out;
  } catch {
    return {};
  }
}

function writeMap(map: ToneMap): void {
  try {
    if (Object.keys(map).length === 0) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, JSON.stringify(map));
  } catch {
    /* storage denied — the tone just won't stick */
  }
  window.dispatchEvent(new Event(EVENT));
}

/** Non-reactive lookup for the incoming-message path. */
export function getChatTone(code: string): ChatTone {
  return readMap()[code] ?? "default";
}

/** `default` removes the override; any other tone stores it. */
export function setChatTone(code: string, tone: ChatTone): void {
  const map = readMap();
  if (tone === "default") delete map[code];
  else map[code] = tone;
  writeMap(map);
}

/** Identity wipe hook (called from heymama's wipeStoredIdentity). */
export function clearChatTones(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event(EVENT));
}

/** Reactive snapshot for the chat-header tone menu. */
export function useChatTones(): ToneMap {
  const [map, setMap] = useState<ToneMap>(() => readMap());
  useEffect(() => {
    const sync = () => setMap(readMap());
    window.addEventListener(EVENT, sync);
    return () => window.removeEventListener(EVENT, sync);
  }, []);
  return map;
}

/* ---------- playback ---------- */

let sharedCtx: AudioContext | null = null;

function audioCtx(): AudioContext | null {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedCtx || sharedCtx.state === "closed") sharedCtx = new AudioCtx();
    if (sharedCtx.state === "suspended") void sharedCtx.resume();
    return sharedCtx;
  } catch {
    return null;
  }
}

/**
 * Play a tone (also used to preview a picker choice — pass `muted: false`
 * from the click handler so the preview always sounds, muted chat or not).
 * Best-effort: autoplay restrictions and missing APIs fail silently, like
 * the default chime.
 */
export function playChatTone(tone: ChatTone, muted: boolean): void {
  if (muted) return;
  try {
    const ctx = audioCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    // One shaped blip; `at` sequences several into a pattern.
    const blip = (
      at: number,
      from: number,
      to: number,
      dur: number,
      peak: number,
      wave: OscillatorType = "sine",
    ) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = wave;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.setValueAtTime(from, now + at);
      if (to !== from) osc.frequency.exponentialRampToValueAtTime(to, now + at + dur);
      gain.gain.setValueAtTime(peak, now + at);
      gain.gain.exponentialRampToValueAtTime(0.001, now + at + dur);
      osc.start(now + at);
      osc.stop(now + at + dur + 0.02);
    };

    switch (tone) {
      case "default":
        // Same shape as ChatPanel's receive chime (660 → 520, 0.18s).
        blip(0, 660, 520, 0.18, 0.1);
        break;
      case "chime":
        blip(0, 880, 880, 0.12, 0.09);
        blip(0.12, 1175, 1175, 0.22, 0.09);
        break;
      case "pop":
        blip(0, 950, 300, 0.09, 0.12, "triangle");
        break;
      case "bell":
        blip(0, 1319, 1319, 0.5, 0.08, "triangle");
        blip(0.03, 1976, 1976, 0.4, 0.04);
        break;
      case "pulse":
        blip(0, 520, 520, 0.1, 0.09);
        blip(0.16, 660, 660, 0.14, 0.09);
        break;
      case "knock":
        blip(0, 200, 120, 0.06, 0.14, "square");
        blip(0.1, 180, 110, 0.06, 0.12, "square");
        break;
    }
  } catch {
    // ignore audio autoplay restriction
  }
}

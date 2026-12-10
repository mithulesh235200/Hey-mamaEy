/**
 * Per-chat bubble colors: give one chat its own accent so your favourite
 * conversations are recognisable at a glance.
 *
 * Local-only (localStorage), keyed by space code like mutes and tones, and
 * wiped with the identity. Colors are plain hex pairs (background +
 * readable text) so they can be applied with inline styles — no generated
 * Tailwind class names to purge.
 */

import { useEffect, useState } from "react";

export type ChatColorId =
  | "default"
  | "rose"
  | "orange"
  | "amber"
  | "emerald"
  | "teal"
  | "blue"
  | "indigo"
  | "violet"
  | "pink"
  | "slate";

export interface ChatColor {
  id: ChatColorId;
  label: string;
  /** Bubble background. */
  bg: string;
  /** Text color chosen for contrast against `bg`. */
  fg: string;
}

/** Picker entries in menu order — `default` clears the override. */
export const CHAT_COLORS: ReadonlyArray<ChatColor> = [
  { id: "default", label: "Default", bg: "#000000", fg: "#ffffff" },
  { id: "rose", label: "Rose", bg: "#e11d48", fg: "#ffffff" },
  { id: "orange", label: "Orange", bg: "#ea580c", fg: "#ffffff" },
  { id: "amber", label: "Amber", bg: "#d97706", fg: "#ffffff" },
  { id: "emerald", label: "Emerald", bg: "#059669", fg: "#ffffff" },
  { id: "teal", label: "Teal", bg: "#0d9488", fg: "#ffffff" },
  { id: "blue", label: "Blue", bg: "#2563eb", fg: "#ffffff" },
  { id: "indigo", label: "Indigo", bg: "#4f46e5", fg: "#ffffff" },
  { id: "violet", label: "Violet", bg: "#7c3aed", fg: "#ffffff" },
  { id: "pink", label: "Pink", bg: "#db2777", fg: "#ffffff" },
  { id: "slate", label: "Slate", bg: "#334155", fg: "#ffffff" },
];

const KEY = "heymamaey.chatColors.v1";
const EVENT = "heymamaey:chat-colors-updated";

type ColorMap = Record<string, ChatColorId>;

const COLOR_IDS = new Set<string>(
  CHAT_COLORS.filter((entry) => entry.id !== "default").map((entry) => entry.id),
);

function isColorId(value: unknown): value is ChatColorId {
  return typeof value === "string" && COLOR_IDS.has(value);
}

function readMap(): ColorMap {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: ColorMap = {};
    for (const [code, color] of Object.entries(parsed as Record<string, unknown>)) {
      if (isColorId(color)) out[code] = color;
    }
    return out;
  } catch {
    return {};
  }
}

function writeMap(map: ColorMap): void {
  try {
    if (Object.keys(map).length === 0) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, JSON.stringify(map));
  } catch {
    /* storage denied — the color just won't stick */
  }
  window.dispatchEvent(new Event(EVENT));
}

/** Non-reactive lookup for rendering bubbles. */
export function getChatColor(code: string): ChatColorId {
  return readMap()[code] ?? "default";
}

/** `default` removes the override; any other id stores it. */
export function setChatColor(code: string, color: ChatColorId): void {
  const map = readMap();
  if (color === "default") delete map[code];
  else map[code] = color;
  writeMap(map);
}

/** Identity wipe hook (called from heymama's wipeStoredIdentity). */
export function clearChatColors(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event(EVENT));
}

/** Reactive snapshot for the chat-header color menu. */
export function useChatColors(): ColorMap {
  const [map, setMap] = useState<ColorMap>(() => readMap());
  useEffect(() => {
    const sync = () => setMap(readMap());
    window.addEventListener(EVENT, sync);
    return () => window.removeEventListener(EVENT, sync);
  }, []);
  return map;
}

/** Resolved background/text pair for a bubble, or null for "default". */
export function resolveChatColor(id: ChatColorId): { bg: string; fg: string } | null {
  if (id === "default") return null;
  const entry = CHAT_COLORS.find((color) => color.id === id);
  return entry ? { bg: entry.bg, fg: entry.fg } : null;
}

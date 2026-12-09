import { useSyncExternalStore } from "react";

// Recently used emojis for the picker's ⏱️ tab. Local-only — never uploaded —
// stored under heymamaey.* so the duress vault sweeps it with everything else.

export const RECENT_EMOJIS_KEY = "heymamaey.recentEmojis.v1";
const MAX_RECENT = 24;

let recent: string[] = [];
const listeners = new Set<() => void>();
const EMPTY: string[] = [];

function emit() {
  listeners.forEach((listener) => listener());
}

function load(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_EMOJIS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((value): value is string => typeof value === "string")
      .slice(0, MAX_RECENT);
  } catch {
    return [];
  }
}

recent = load();

function persist() {
  try {
    window.localStorage.setItem(RECENT_EMOJIS_KEY, JSON.stringify(recent));
  } catch {
    /* storage full/denied — recents are best-effort */
  }
}

/** Move an emoji to the front of the recents list (dedup, cap at 24). */
export function addRecentEmoji(emoji: string): void {
  if (!emoji) return;
  const next = [emoji, ...recent.filter((item) => item !== emoji)].slice(0, MAX_RECENT);
  if (next.length === recent.length && next.every((item, i) => item === recent[i])) return;
  recent = next;
  persist();
  emit();
}

/** Wipe every recent emoji (fresh identity / duress — nothing outlives its owner). */
export function clearRecentEmojis(): void {
  if (recent.length === 0) return;
  recent = [];
  try {
    window.localStorage.removeItem(RECENT_EMOJIS_KEY);
  } catch {
    /* ignore */
  }
  emit();
}

/** Reactive snapshot for the emoji picker. */
export function useRecentEmojis(): string[] {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => recent,
    () => EMPTY,
  );
}

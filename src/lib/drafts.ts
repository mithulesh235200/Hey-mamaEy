import { useSyncExternalStore } from "react";

// Chat drafts: unsent composer text kept per space, so switching chats
// never loses what you were writing (WhatsApp "Draft" in the list).
// Local-only — never uploaded — and stored under heymamaey.* so the
// duress vault sweeps it with everything else.

export const DRAFTS_KEY = "heymamaey.drafts.v1";

let drafts: Record<string, string> = {};
const listeners = new Set<() => void>();
const EMPTY: Record<string, string> = {};

function emit() {
  listeners.forEach((listener) => listener());
}

function load(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(DRAFTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [code, text] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof text === "string" && text.trim()) out[code] = text;
    }
    return out;
  } catch {
    return {};
  }
}

drafts = load();

function persist() {
  try {
    window.localStorage.setItem(DRAFTS_KEY, JSON.stringify(drafts));
  } catch {
    /* storage full/denied — a draft is best-effort */
  }
}

/** Save a space's draft; empty text deletes it. Notifies list subscribers. */
export function setDraft(code: string, text: string): void {
  if (!code) return;
  const value = text.trim() ? text : "";
  if (drafts[code] === value) return;
  const next = { ...drafts };
  if (value) next[code] = value;
  else delete next[code];
  drafts = next;
  persist();
  emit();
}

export function getDraft(code: string): string {
  return drafts[code] ?? "";
}

/** Wipe every draft (fresh identity / duress — no text outlives its owner). */
export function clearDrafts(): void {
  if (Object.keys(drafts).length === 0) return;
  drafts = {};
  try {
    window.localStorage.removeItem(DRAFTS_KEY);
  } catch {
    /* ignore */
  }
  emit();
}

/** Reactive snapshot for the chat lists (Sidebar / MobileHome). */
export function useDrafts(): Record<string, string> {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => drafts,
    () => EMPTY,
  );
}

/**
 * Quick replies: short answers you send often ("On my way!"), inserted
 * from the composer by typing "/shortcut".
 *
 * Local-only (localStorage) — nothing leaves the device — and wiped with
 * the identity, like every other HeyMamaEy local store.
 */

import { useEffect, useState } from "react";

export type QuickReply = {
  id: string;
  /** Trigger typed after "/", lower-case, no spaces. */
  shortcut: string;
  /** The full text dropped into the composer. */
  text: string;
};

export const QUICK_REPLIES_KEY = "heymamaey.quickReplies.v1";
const EVENT = "heymamaey:quick-replies-updated";
const MAX_REPLIES = 200;

function isQuickReply(value: unknown): value is QuickReply {
  if (typeof value !== "object" || value === null) return false;
  const entry = value as Partial<QuickReply>;
  return (
    typeof entry.id === "string" &&
    typeof entry.shortcut === "string" &&
    typeof entry.text === "string"
  );
}

function readList(): QuickReply[] {
  try {
    const raw = localStorage.getItem(QUICK_REPLIES_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isQuickReply).slice(0, MAX_REPLIES);
  } catch {
    return [];
  }
}

function writeList(list: QuickReply[]): void {
  try {
    localStorage.setItem(QUICK_REPLIES_KEY, JSON.stringify(list.slice(0, MAX_REPLIES)));
  } catch {
    /* storage denied — the reply just won't stick */
  }
  window.dispatchEvent(new Event(EVENT));
}

/** Fresh snapshot (non-reactive). Prefer useQuickReplies() in components. */
export function loadQuickReplies(): QuickReply[] {
  return readList();
}

/** Creates or replaces the reply for `shortcut`. Empty input is ignored. */
export function saveQuickReply(shortcut: string, text: string): boolean {
  const clean = shortcut.trim().replace(/^\/+/, "").replace(/\s+/g, "-").toLowerCase();
  const body = text.trim();
  if (!clean || !body) return false;
  const entry: QuickReply = {
    id:
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `${Date.now()}`,
    shortcut: clean,
    text: body,
  };
  const next = readList().filter((reply) => reply.shortcut !== clean);
  next.unshift(entry);
  writeList(next);
  return true;
}

export function removeQuickReply(id: string): void {
  writeList(readList().filter((reply) => reply.id !== id));
}

/** Identity wipe hook (called from heymama's wipeStoredIdentity). */
export function clearQuickReplies(): void {
  try {
    localStorage.removeItem(QUICK_REPLIES_KEY);
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event(EVENT));
}

/** Reactive snapshot for the composer popup and the manager modal. */
export function useQuickReplies(): QuickReply[] {
  const [list, setList] = useState<QuickReply[]>(() => readList());
  useEffect(() => {
    const sync = () => setList(readList());
    window.addEventListener(EVENT, sync);
    return () => window.removeEventListener(EVENT, sync);
  }, []);
  return list;
}

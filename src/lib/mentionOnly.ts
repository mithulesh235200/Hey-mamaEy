/**
 * Mention-only rooms (gap #10): one switch per chat that silences every
 * alert except messages that ping ME ("@YourName", or "@everyone" in a
 * group). The room still shows unread numbers and the "@ You" tag — only
 * sound, pop-ups and push are held back, exactly like mute does.
 *
 * Local-only (localStorage), keyed by space code like mutes/tones, and
 * wiped with the identity. Checked at all three alert points:
 *   - in-app chime + desktop notification (ChatPanel's message effect)
 *   - the foreground push toast (routes/index.tsx)
 *   - background push, via the mirror on the push token row (push.ts)
 *
 * NOTE: heymama.ts imports the wipe/forget helpers from here, so heymama
 * and push must only ever be reached through dynamic import (no cycle).
 */

import { useEffect, useState } from "react";
import { textMentions, textMentionsEveryone } from "./mentions";

const KEY = "heymamaey.mentionOnly.v1";
const EVENT = "heymamaey:mention-only-updated";

function readList(): string[] {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    const out: string[] = [];
    for (const item of parsed) {
      if (typeof item === "string" && item && !out.includes(item)) out.push(item);
    }
    return out;
  } catch {
    return []; /* storage blocked — every room behaves normally */
  }
}

function save(list: string[]): void {
  try {
    if (list.length === 0) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* storage denied — the switch just won't stick */
  }
  window.dispatchEvent(new Event(EVENT));
  void syncToPush();
}

/** Push mirror: a mention-only room must stay quiet while the app is
 *  closed, so the flag (and my name, for "@Name" matching) ride the token
 *  row. Best-effort — the next flush repairs a missed sync. */
async function syncToPush(): Promise<void> {
  try {
    const hm = await import("./heymama");
    const uid = hm.store.get().userId;
    if (!uid) return;
    const { flushPushToken } = await import("./push");
    await flushPushToken(uid);
  } catch {
    /* offline / not registered yet — next flush retries */
  }
}

/** Non-reactive lookup for the incoming-message paths. */
export function isMentionOnly(code: string): boolean {
  return readList().includes(code);
}

/** Snapshot of every mention-only room (push mirror + tests). */
export function getMentionOnlyCodes(): string[] {
  return readList();
}

export function setMentionOnly(code: string, on: boolean): void {
  if (!code) return;
  const list = readList();
  save(on ? [...list, code] : list.filter((c) => c !== code));
}

/** Leaving/deleting a room drops its flag (called from forgetSpaceCode). */
export function forgetMentionOnly(code: string): void {
  if (!code) return;
  const list = readList();
  if (!list.includes(code)) return;
  save(list.filter((c) => c !== code));
}

/** Identity wipe hook (called from heymama's wipeStoredIdentity). */
export function clearMentionOnly(): void {
  if (readList().length === 0) return;
  save([]);
}

/** Reactive snapshot of the mention-only codes (bell menu checkmark). */
export function useMentionOnly(): string[] {
  const [list, setList] = useState<string[]>(readList);
  useEffect(() => {
    const sync = () => setList(readList());
    window.addEventListener(EVENT, sync);
    sync();
    return () => window.removeEventListener(EVENT, sync);
  }, []);
  return list;
}

/**
 * The one test every alert point shares: does this message ping me?
 * "@YourName" always counts; "@everyone"/"@all" counts too (the sender
 * deliberately rang the whole room).
 */
export function messagePingsMe(text: string | null | undefined, name: string): boolean {
  return textMentions(text, name) || textMentionsEveryone(text);
}

/**
 * "Note to self": a private space holding only you. One pointer in
 * localStorage maps to the space id — the space itself lives server-side
 * like any other, so search, reminders, send-later and forward all work
 * inside it with no special cases.
 *
 * Local-only (the pointer), wiped with the identity like every other
 * heymamaey.* key. If the space is deleted, the next open creates a fresh
 * one — the stale pointer is never fatal.
 */

import { useEffect, useState } from "react";

const KEY = "heymamaey.selfSpace.v1";
const EVENT = "heymamaey:self-space-updated";

/** The space id of the current Note to self space, or null if none yet. */
export function getSelfSpaceId(): string | null {
  try {
    const value = window.localStorage.getItem(KEY);
    // Space ids are server UUIDs — accept any non-empty plain string.
    return value && value.trim().length > 0 ? value : null;
  } catch {
    return null;
  }
}

/** Remember which space is the Note to self one. */
export function setSelfSpaceId(id: string): void {
  try {
    window.localStorage.setItem(KEY, id);
  } catch {
    /* quota/denied — the button just recreates next session */
  }
  window.dispatchEvent(new Event(EVENT));
}

/** Forget the pointer (identity wipe, or the space was deleted). */
export function clearSelfSpace(): void {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event(EVENT));
}

/** Reactive id so the button can react to creation/deletion. */
export function useSelfSpaceId(): string | null {
  const [id, setId] = useState<string | null>(() => getSelfSpaceId());
  useEffect(() => {
    const sync = () => setId(getSelfSpaceId());
    sync();
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  return id;
}

/**
 * Open the Note to self space, creating it on first use. Returns the space
 * id or null (offline / RPC failed — the caller toasts). A pointer to a
 * space this identity no longer has (deleted) is dropped and replaced with
 * a fresh one, so the button never dead-ends.
 *
 * Dynamic heymama import: heymama statically imports this module for the
 * wipe, so a static import here would close the cycle (same pattern as
 * contacts.ts).
 */
/** In-flight create/open — a double-tap must never spawn two note chats. */
let opening: Promise<string | null> | null = null;

export async function openSelfSpace(): Promise<string | null> {
  if (opening) return opening;
  opening = openSelfSpaceOnce().finally(() => {
    opening = null;
  });
  return opening;
}

async function openSelfSpaceOnce(): Promise<string | null> {
  const hm = await import("./heymama");
  const stored = getSelfSpaceId();
  if (stored) {
    const current = hm.store.get();
    const existing = current.spaces.find((s) => s.id === stored);
    if (existing) {
      hm.setActiveSpace(existing.id);
      hm.markSpaceAsRead(existing.id);
      return existing.id;
    }
    if (!current.ready) {
      // Spaces still loading — trust the pointer instead of declaring it
      // stale and spawning a duplicate note chat.
      hm.setActiveSpace(stored);
      return stored;
    }
    // Stale pointer — the space is gone. Fall through and make a new one.
    clearSelfSpace();
  }
  try {
    const created = await hm.createSpace("Note to self", { mode: "private" });
    if (!created) return null;
    setSelfSpaceId(created.id);
    // Pin it once so it sits at the top of the chat list from day one.
    // Only at creation — if the user unpins later, that choice sticks.
    if (!hm.store.get().pinnedCodes.includes(created.code)) hm.togglePin(created.code);
    return created.id;
  } catch {
    return null;
  }
}
